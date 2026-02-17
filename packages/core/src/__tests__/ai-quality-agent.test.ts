import { describe, it, expect, beforeAll } from 'vitest';
import { ObfuscationEngine } from '../engine.js';
import type { EntityType, ObfuscationStore } from '../types.js';
import { ALL_SCENARIOS, mockAIResponses, type MockScenario, type MockAIResponse } from './mock-data.js';

/**
 * AI Quality Agent — Response Usefulness Analysis
 *
 * This test suite evaluates whether the obfuscation/de-obfuscation pipeline
 * produces outputs that are actually useful:
 *
 * 1. Round-trip fidelity — does obfuscate→deobfuscate restore the original?
 * 2. Token coherence — do tokens in obfuscated text make structural sense?
 * 3. AI response usability — after de-obfuscation, is the AI response useful?
 * 4. Structured output — can slide decks, JSON, etc. survive the round-trip?
 * 5. Context preservation — does non-sensitive content remain intact?
 */

class MemoryStore implements ObfuscationStore {
  private mappings = new Map<EntityType, Map<string, string>>();
  private counters = new Map<EntityType, number>();
  loadAllMappings() { return new Map(this.mappings); }
  getMapping(v: string, t: EntityType) { return this.mappings.get(t)?.get(v) ?? null; }
  saveMapping(v: string, t: EntityType, token: string, _d: any) {
    if (!this.mappings.has(t)) this.mappings.set(t, new Map());
    this.mappings.get(t)!.set(v, token);
    const num = parseInt(token.match(/(\d+)/)?.[1] ?? '0');
    const cur = this.counters.get(t) ?? 0;
    if (num > cur) this.counters.set(t, num);
  }
  getMaxCounter(t: EntityType) { return this.counters.get(t) ?? 0; }
}

interface QualityFinding {
  check: string;
  passed: boolean;
  detail: string;
  severity: 'critical' | 'warning' | 'info';
}

/**
 * Check that the obfuscated text is still structurally coherent
 * (readable English with tokens in place of entities).
 */
function checkTokenCoherence(obfuscatedText: string): QualityFinding[] {
  const findings: QualityFinding[] = [];

  // Tokens should be surrounded by whitespace or punctuation (not jammed into words)
  const tokens = obfuscatedText.match(/\[\w+_\d{3}\]/g) ?? [];
  for (const token of tokens) {
    const idx = obfuscatedText.indexOf(token);
    if (idx > 0) {
      const charBefore = obfuscatedText[idx - 1];
      const isClean = /[\s,.;:!?()\-"']/.test(charBefore);
      if (!isClean) {
        findings.push({
          check: 'Token Boundary',
          passed: false,
          detail: `Token ${token} is not cleanly separated (char before: "${charBefore}")`,
          severity: 'warning',
        });
      }
    }
  }

  // Check that the text still has readable structure
  const lines = obfuscatedText.split('\n').filter((l) => l.trim());
  if (lines.length === 0) {
    findings.push({
      check: 'Text Structure',
      passed: false,
      detail: 'Obfuscated text is empty',
      severity: 'critical',
    });
  }

  return findings;
}

/**
 * Check that non-sensitive content (common English words, structural text)
 * survived obfuscation intact.
 */
function checkContextPreservation(originalText: string, obfuscatedText: string): QualityFinding[] {
  const findings: QualityFinding[] = [];

  // Extract structural/context words from original (common phrases that shouldn't be obfuscated)
  const contextPhrases = [
    'CONFIDENTIAL', 'Key terms', 'Purchase price', 'Expected close',
    'Budget allocation', 'Engineering', 'Marketing', 'Sales',
    'Performance rating', 'Retention risk', 'Architecture Overview',
    'Compliance', 'pipeline', 'Champion', 'Close probability',
    'slide', 'pitch deck', 'Revenue', 'Burn rate', 'Runway',
  ];

  let preserved = 0;
  let checked = 0;

  for (const phrase of contextPhrases) {
    if (originalText.toLowerCase().includes(phrase.toLowerCase())) {
      checked++;
      if (obfuscatedText.toLowerCase().includes(phrase.toLowerCase())) {
        preserved++;
      }
    }
  }

  if (checked > 0) {
    const ratio = preserved / checked;
    findings.push({
      check: 'Context Preservation',
      passed: ratio >= 0.7,
      detail: `${preserved}/${checked} context phrases preserved (${(ratio * 100).toFixed(0)}%)`,
      severity: ratio < 0.5 ? 'critical' : ratio < 0.7 ? 'warning' : 'info',
    });
  }

  return findings;
}

/**
 * Check the de-obfuscated AI response for usefulness.
 */
function checkResponseUsefulness(
  deobfuscatedResponse: string,
  expectedTerms: string[],
): QualityFinding[] {
  const findings: QualityFinding[] = [];

  // Check that expected original terms appear in the de-obfuscated response
  let restoredCount = 0;
  for (const term of expectedTerms) {
    if (deobfuscatedResponse.includes(term)) {
      restoredCount++;
    }
  }

  const restoredRatio = expectedTerms.length > 0 ? restoredCount / expectedTerms.length : 1;
  findings.push({
    check: 'Term Restoration',
    passed: restoredRatio >= 0.5,
    detail: `${restoredCount}/${expectedTerms.length} expected terms restored (${(restoredRatio * 100).toFixed(0)}%)`,
    severity: restoredRatio < 0.3 ? 'critical' : restoredRatio < 0.5 ? 'warning' : 'info',
  });

  // Check that no tokens remain in the de-obfuscated response
  const remainingTokens = deobfuscatedResponse.match(/\[\w+_\d{3}\]/g) ?? [];
  findings.push({
    check: 'No Residual Tokens',
    passed: remainingTokens.length === 0,
    detail: remainingTokens.length > 0
      ? `${remainingTokens.length} unresolved tokens remain: ${remainingTokens.slice(0, 3).join(', ')}`
      : 'All tokens resolved to original values',
    severity: remainingTokens.length > 0 ? 'critical' : 'info',
  });

  // Check that the response has meaningful content (not empty or gibberish)
  const wordCount = deobfuscatedResponse.split(/\s+/).filter((w) => w.length > 2).length;
  findings.push({
    check: 'Content Substance',
    passed: wordCount >= 10,
    detail: `Response contains ${wordCount} meaningful words`,
    severity: wordCount < 10 ? 'critical' : 'info',
  });

  return findings;
}

describe('AI Quality Agent — Response Usefulness Analysis', () => {
  const enginesByScenario = new Map<string, ObfuscationEngine>();

  beforeAll(async () => {
    for (const scenario of ALL_SCENARIOS) {
      const store = new MemoryStore();
      const engine = new ObfuscationEngine(store);
      await engine.obfuscate(scenario.input);
      enginesByScenario.set(scenario.name, engine);
    }
  });

  describe('Check 1: Round-Trip Fidelity', () => {
    for (const scenario of ALL_SCENARIOS) {
      it(`perfectly restores original text in: ${scenario.name}`, async () => {
        const store = new MemoryStore();
        const engine = new ObfuscationEngine(store);
        const result = await engine.obfuscate(scenario.input);
        const restored = engine.deobfuscate(result.text);
        expect(restored).toBe(scenario.input);
      });
    }
  });

  describe('Check 2: Token Coherence', () => {
    for (const scenario of ALL_SCENARIOS) {
      it(`tokens are cleanly placed in: ${scenario.name}`, async () => {
        const store = new MemoryStore();
        const engine = new ObfuscationEngine(store);
        const result = await engine.obfuscate(scenario.input);
        const findings = checkTokenCoherence(result.text);

        const criticals = findings.filter((f) => f.severity === 'critical');
        expect(criticals).toHaveLength(0);

        // Warnings are acceptable but should be minimal
        const warnings = findings.filter((f) => !f.passed);
        if (warnings.length > 0) {
          console.log(`\n[QUALITY] ${scenario.name} — Token coherence warnings:`);
          for (const w of warnings.slice(0, 3)) {
            console.log(`  ${w.detail}`);
          }
        }
      });
    }
  });

  describe('Check 3: Context Preservation', () => {
    for (const scenario of ALL_SCENARIOS) {
      it(`preserves non-sensitive context in: ${scenario.name}`, async () => {
        const store = new MemoryStore();
        const engine = new ObfuscationEngine(store);
        const result = await engine.obfuscate(scenario.input);
        const findings = checkContextPreservation(scenario.input, result.text);

        for (const finding of findings) {
          if (!finding.passed) {
            console.log(`\n[QUALITY] ${scenario.name} — ${finding.detail}`);
          }
          // Context preservation should be at least adequate
          if (finding.severity === 'critical') {
            expect(finding.passed).toBe(true);
          }
        }
      });
    }
  });

  describe('Check 4: AI Response De-obfuscation', () => {
    it('produces useful de-obfuscated response for a realistic AI reply', async () => {
      const store = new MemoryStore();
      const engine = new ObfuscationEngine(store);

      // Seed the engine — the engine assigns real tokens
      const seedResult = await engine.obfuscate(
        'at Acme Corporation the CEO Margaret Liu. Revenue $180M. Contact margaret@acme.com.'
      );

      // Build original->token map from the seed
      const originalToToken = new Map<string, string>();
      for (const [token, original] of seedResult.tokenMap) {
        originalToToken.set(original, token);
      }

      // Build a mock AI response using the ACTUAL tokens the engine created
      const emailToken = originalToToken.get('margaret@acme.com') ?? '[EMAIL_001]';
      const finToken = [...originalToToken.entries()].find(([orig]) => orig.includes('$180M'))?.[1] ?? '[FINANCIAL_001]';

      const aiResponse = `Based on your data, the company shows strong growth with ${finToken} in revenue. ` +
        `For further details, reach out to ${emailToken}. The metrics are impressive.`;

      const deobfuscated = engine.deobfuscate(aiResponse);

      // Check key qualities of the de-obfuscated response
      expect(deobfuscated).toContain('$180M');
      expect(deobfuscated).toContain('margaret@acme.com');
      expect(deobfuscated).not.toMatch(/\[\w+_\d{3}\]/);

      const findings = checkResponseUsefulness(deobfuscated, ['$180M', 'margaret@acme.com']);
      const criticals = findings.filter((f) => f.severity === 'critical' && !f.passed);
      expect(criticals).toHaveLength(0);

      console.log(`\n[QUALITY] Realistic AI response:`);
      for (const f of findings) {
        const icon = f.passed ? 'PASS' : 'FAIL';
        console.log(`  [${icon}] ${f.check}: ${f.detail}`);
      }
    });

    it('de-obfuscates multi-entity AI analysis response', async () => {
      const store = new MemoryStore();
      const engine = new ObfuscationEngine(store);

      // Seed with sales data
      const seedResult = await engine.obfuscate(
        'Contact michael@test.com about the $4.8M deal. Also reach jane@test.com for the $2.1M renewal.'
      );

      const originalToToken = new Map<string, string>();
      for (const [token, original] of seedResult.tokenMap) {
        originalToToken.set(original, token);
      }

      const email1Token = originalToToken.get('michael@test.com') ?? '[EMAIL_001]';
      const email2Token = originalToToken.get('jane@test.com') ?? '[EMAIL_002]';
      const fin1Token = [...originalToToken.entries()].find(([orig]) => orig.includes('$4.8M'))?.[1] ?? '[FINANCIAL_001]';
      const fin2Token = [...originalToToken.entries()].find(([orig]) => orig.includes('$2.1M'))?.[1] ?? '[FINANCIAL_002]';

      const aiResponse = `## Deal Analysis\n\n` +
        `**Deal 1**: ${fin1Token} — Contact: ${email1Token}\n` +
        `**Deal 2**: ${fin2Token} — Contact: ${email2Token}\n\n` +
        `Total pipeline: combined value of both deals is strong.`;

      const deobfuscated = engine.deobfuscate(aiResponse);
      expect(deobfuscated).toContain('$4.8M');
      expect(deobfuscated).toContain('$2.1M');
      expect(deobfuscated).toContain('michael@test.com');
      expect(deobfuscated).toContain('jane@test.com');
      expect(deobfuscated).not.toMatch(/\[\w+_\d{3}\]/);
    });
  });

  describe('Check 5: Structured Output De-obfuscation', () => {
    it('de-obfuscates a JSON slide deck structure', async () => {
      const store = new MemoryStore();
      const engine = new ObfuscationEngine(store);

      // Seed with data — obfuscate to build the token map
      const seedResult = await engine.obfuscate(
        'at Acme Corporation the CEO Margaret Liu. Revenue $180M. Contact margaret@acme.com.'
      );

      // Build a lookup: original value -> token (invert the tokenMap which is token->original)
      const originalToToken = new Map<string, string>();
      for (const [token, original] of seedResult.tokenMap) {
        originalToToken.set(original, token);
      }

      // Use the actual tokens the engine assigned
      const orgToken = originalToToken.get('Acme Corporation')
        ?? originalToToken.get('Margaret Liu') // fallback — heuristic might classify differently
        ?? '[ORG_001]';
      const personToken = [...originalToToken.entries()].find(([orig]) => orig.includes('Margaret'))?.[1] ?? '[PERSON_001]';
      const financialToken = [...originalToToken.entries()].find(([orig]) => orig.includes('$'))?.[1] ?? '[FINANCIAL_001]';
      const emailToken = originalToToken.get('margaret@acme.com') ?? '[EMAIL_001]';

      const structuredResponse = {
        slides: [
          {
            title: `${orgToken} Investor Pitch`,
            bullets: [`CEO: ${personToken}`, `ARR: ${financialToken}`],
          },
          {
            title: 'Contact',
            bullets: [`Email: ${emailToken}`, 'Phone: See appendix'],
          },
        ],
        metadata: { company: orgToken, presenter: personToken },
      };

      const restored = engine.deobfuscateStructured(structuredResponse) as any;

      // Verify structural integrity
      expect(restored.slides).toHaveLength(2);
      expect(restored.slides[0].bullets).toHaveLength(2);

      // Verify no tokens remain
      const asString = JSON.stringify(restored);
      expect(asString).not.toMatch(/\[\w+_\d{3}\]/);

      // Verify data was restored (check the original values appear somewhere in output)
      expect(asString).toContain('margaret@acme.com');
      expect(asString).toContain('$180M');
    });

    it('de-obfuscates nested markdown document', async () => {
      const store = new MemoryStore();
      const engine = new ObfuscationEngine(store);
      const seedResult = await engine.obfuscate(
        'at Bank of America the deal $4.8M led by Michael Torres at m.torres@bofa.com.'
      );

      // Use actual tokens from the engine
      const originalToToken = new Map<string, string>();
      for (const [token, original] of seedResult.tokenMap) {
        originalToToken.set(original, token);
      }

      const finToken = [...originalToToken.entries()].find(([orig]) => orig.includes('$4.8M'))?.[1] ?? '[FINANCIAL_001]';
      const emailToken = originalToToken.get('m.torres@bofa.com') ?? '[EMAIL_001]';

      const markdown = `# Deal Summary\n\nDeal value: ${finToken} ARR\nContact: ${emailToken}\nProbability: 75%\n\n### Recommendation\nProceed with engagement.`;

      const restored = engine.deobfuscate(markdown);
      expect(restored).toContain('$4.8M');
      expect(restored).toContain('m.torres@bofa.com');
      expect(restored).toContain('75%'); // Non-sensitive data preserved
      expect(restored).not.toMatch(/\[\w+_\d{3}\]/);
    });
  });

  describe('Composite Quality Score', () => {
    it('generates quality report across all scenarios', async () => {
      const report: {
        scenario: string;
        roundTrip: boolean;
        contextPreservation: number;
        tokenCount: number;
        grade: string;
      }[] = [];

      for (const scenario of ALL_SCENARIOS) {
        const store = new MemoryStore();
        const engine = new ObfuscationEngine(store);
        const result = await engine.obfuscate(scenario.input);
        const restored = engine.deobfuscate(result.text);

        const roundTrip = restored === scenario.input;
        const contextFindings = checkContextPreservation(scenario.input, result.text);
        const contextScore = contextFindings.length > 0
          ? (contextFindings[0].detail.match(/(\d+)%/)?.[1] ?? '0')
          : '100';
        const tokenCount = (result.text.match(/\[\w+_\d{3}\]/g) ?? []).length;

        const grade = roundTrip && parseInt(contextScore) >= 70 ? 'A'
          : roundTrip ? 'B'
          : 'C';

        report.push({
          scenario: scenario.name,
          roundTrip,
          contextPreservation: parseInt(contextScore),
          tokenCount,
          grade,
        });
      }

      console.log('\n═══════════════════════════════════════════════');
      console.log('  AI QUALITY AGENT — USEFULNESS REPORT');
      console.log('═══════════════════════════════════════════════');
      for (const r of report) {
        console.log(`\n  ${r.scenario}`);
        console.log(`    Grade: ${r.grade} | Round-trip: ${r.roundTrip ? 'PASS' : 'FAIL'} | Context: ${r.contextPreservation}% | Tokens: ${r.tokenCount}`);
      }
      console.log('\n═══════════════════════════════════════════════\n');

      // All scenarios must have perfect round-trip fidelity
      expect(report.every((r) => r.roundTrip)).toBe(true);
    });
  });
});

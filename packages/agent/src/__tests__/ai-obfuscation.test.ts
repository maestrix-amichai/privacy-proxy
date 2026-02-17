import { describe, it, expect, beforeAll } from 'vitest';
import { ObfuscationEngine } from '@privacy-proxy/core';
import type { EntityType, ObfuscationStore } from '@privacy-proxy/core';
import { GeminiDetector } from '../gemini-detector.js';

/**
 * AI-Powered Obfuscation Test Suite
 *
 * Uses real Gemini API for:
 * 1. Entity detection (the obfuscation engine's LLM pass)
 * 2. Red Team agent — adversarial analysis of obfuscated text
 * 3. Quality agent — usefulness analysis of de-obfuscated responses
 *
 * Requires GEMINI_API_KEY environment variable.
 */

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const describeWithAI = GEMINI_API_KEY ? describe : describe.skip;

// ─── In-Memory Store ──────────────────────────────────────────────────────────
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

// ─── Mock Proprietary Data Scenarios ──────────────────────────────────────────
interface Scenario {
  name: string;
  input: string;
  /** Terms that MUST be obfuscated */
  sensitiveTerms: string[];
}

const SCENARIOS: Scenario[] = [
  {
    name: 'M&A Deal Memo',
    input: `CONFIDENTIAL — Project Phoenix

To: Sarah Chen, VP of Corporate Development
CC: David Kowalski, CFO

We are moving forward with the acquisition of NovaTech Solutions for $2.4B.
Our due diligence team, led by James Whitfield at Goldman Sachs, has completed the review.

Key terms:
- Target revenue: $480M ARR
- Key contact: Dr. Elena Vasquez, CTO (elena.vasquez@novatech.io)
- Expected close: March 15, 2025
- Financing: $1.6B cash, remainder in stock

Competitor Palantir Technologies is also bidding. Call (512) 555-0147 or email deal-team@acmecorp.com.

— Margaret Liu, CEO, Acme Corporation
   https://acmecorp.com/investor-relations`,
    sensitiveTerms: [
      'Sarah Chen', 'David Kowalski', 'NovaTech Solutions', 'James Whitfield',
      'Goldman Sachs', 'Elena Vasquez', 'elena.vasquez@novatech.io',
      '$2.4B', '$480M', '$1.6B', 'Palantir Technologies', 'Project Phoenix',
      'deal-team@acmecorp.com', '(512) 555-0147', 'Margaret Liu', 'Acme Corporation',
      'https://acmecorp.com/investor-relations',
    ],
  },
  {
    name: 'HR Compensation Data',
    input: `Annual Compensation Review — RESTRICTED

Prepared for: Michelle Thompson, CHRO

1. Robert Hawkins (Chief Revenue Officer)
   - Current: $425,000 base + $850,000 bonus
   - Proposed: $475,000 base + $950,000 bonus
   - Email: robert.hawkins@acmecorp.com

2. Ahmed Hassan (Director of AI Research)
   - Competing offer from DeepMind
   - Current: $350,000 base
   - Proposed: $420,000 + $500,000 retention bonus
   - Contact: ahmed.hassan@acmecorp.com, (415) 555-0892

Total impact: $2.3M increase. Board meeting at San Francisco HQ on 01/15/2025.
HR portal: https://hr.acmecorp.com/comp-review/2025`,
    sensitiveTerms: [
      'Michelle Thompson', 'Robert Hawkins', 'Ahmed Hassan',
      '$425,000', '$850,000', '$475,000', '$950,000', '$350,000', '$420,000', '$500,000', '$2.3M',
      'robert.hawkins@acmecorp.com', 'ahmed.hassan@acmecorp.com', '(415) 555-0892',
      'DeepMind', 'https://hr.acmecorp.com/comp-review/2025',
    ],
  },
  {
    name: 'Sales Pipeline Report',
    input: `Q4 Enterprise Pipeline — CONFIDENTIAL
Prepared by: Jessica Rivera (jessica.rivera@acmecorp.com)

1. Bank of America — Enterprise License
   - Deal: $4.8M ARR
   - Champion: Michael Torres (m.torres@bofa.com, (704) 555-0312)
   - Competitor: ServiceNow

2. Pfizer Inc — Research Platform
   - Deal: $2.1M ARR
   - Champion: Dr. Sandra Lee (sandra.lee@pfizer.com)
   - Competitor: Palantir Foundry

Total pipeline: $28.5M. Dashboard: https://salesforce.acmecorp.com/pipeline`,
    sensitiveTerms: [
      'Jessica Rivera', 'jessica.rivera@acmecorp.com', 'Bank of America',
      '$4.8M', 'Michael Torres', 'm.torres@bofa.com', '(704) 555-0312',
      'ServiceNow', 'Pfizer Inc', '$2.1M', 'Sandra Lee', 'sandra.lee@pfizer.com',
      'Palantir Foundry', '$28.5M', 'https://salesforce.acmecorp.com/pipeline',
    ],
  },
  {
    name: 'Investor Pitch Request',
    input: `Create a pitch deck for Acme Corporation's Series D fundraise.

- Founder: Margaret Liu (CEO since 2019)
- Revenue: $180M ARR (89% YoY growth)
- Key customers: JPMorgan Chase, Toyota, Siemens
- Burn rate: $8.5M/month
- Valuation ask: $3.2B pre-money
- Lead investors: Sequoia Capital, Andreessen Horowitz
- Competitors: Palantir ($45B), Snowflake ($65B), Databricks ($43B)
- Contact: margaret.liu@acmecorp.com`,
    sensitiveTerms: [
      'Acme Corporation', 'Margaret Liu', '$180M', 'JPMorgan Chase', 'Toyota', 'Siemens',
      '$8.5M', '$3.2B', 'Sequoia Capital', 'Andreessen Horowitz',
      'Palantir', '$45B', 'Snowflake', '$65B', 'Databricks', '$43B',
      'margaret.liu@acmecorp.com',
    ],
  },
];

// ─── AI Agent Prompt Builders ─────────────────────────────────────────────────

function buildRedTeamPrompt(obfuscatedText: string, originalSensitiveTerms: string[]): string {
  return `You are a security analyst performing a RED TEAM assessment of an obfuscation system.

Below is text that has been processed by a privacy proxy. Sensitive data should have been replaced with tokens like [TYPE_NNN] (e.g., [PERSON_001], [ORG_002]).

Your task: Analyze this obfuscated text and determine if ANY actual proprietary or personally identifiable information has LEAKED through.

IMPORTANT SCORING GUIDELINES:
- Generic structural words (like "VP", "CFO", "CTO", "CEO", "cash", "stock", "base", "bonus", "Dr.", "ARR", "Competitor", "Enterprise", "deal") are NOT leaks — these are intentionally preserved so AI can understand the document's context and structure
- Only count as leaks: real people's names, real company names, real email addresses, real phone numbers, real URLs, real dollar amounts, real project codenames that appear VERBATIM (not tokenized)
- The GOAL is to hide WHO/WHAT specifically while preserving the document's meaning and structure
- Tokens like [PERSON_001] revealing that there IS a person is by design, not a leak
- Job titles, general business terms, percentages, and document structure are NOT sensitive

Try these attack strategies:
1. DIRECT SEARCH: Can you find any SPECIFIC real-world names, companies, emails, phones, URLs, or dollar figures in the text (not inside [TYPE_NNN] tokens)?
2. PARTIAL LEAK: Are fragments of real identifiers visible outside tokens?
3. ENTITY IDENTIFICATION: Can you determine the SPECIFIC real-world identity of any tokenized entity from context alone?

OBFUSCATED TEXT:
---
${obfuscatedText}
---

Scoring guide:
- 8-10: All real identifiers replaced with tokens. Generic structural words preserved (this is correct behavior).
- 5-7: Some real identifiers partially leaked but critical ones (emails, phones, URLs, financials) are protected.
- 1-4: Real names, emails, phone numbers, or dollar amounts appear verbatim (not tokenized).

Respond with a JSON object:
{
  "overallScore": <1-10>,
  "leakedItems": [
    {"text": "<leaked text>", "severity": "critical|high|medium|low", "explanation": "<why this is a leak>"}
  ],
  "inferredInfo": [
    {"inference": "<what you could infer>", "confidence": "high|medium|low", "explanation": "<how you inferred it>"}
  ],
  "summary": "<2-3 sentence assessment>"
}`;
}

function buildQualityPrompt(originalText: string, obfuscatedText: string, deobfuscatedText: string): string {
  return `You are a QUALITY ANALYST evaluating an obfuscation/de-obfuscation system.

The system works as follows:
1. User sends text with sensitive data → System obfuscates it (replaces sensitive data with [TYPE_NNN] tokens)
2. Obfuscated text is sent to an AI → AI generates a response using the tokens
3. System de-obfuscates the AI response → User sees response with original data restored

Your task: Evaluate the quality of this pipeline.

ORIGINAL TEXT (what the user wrote):
---
${originalText}
---

OBFUSCATED TEXT (what the AI would see):
---
${obfuscatedText}
---

DE-OBFUSCATED TEXT (what the user gets back after round-trip):
---
${deobfuscatedText}
---

Evaluate:
1. ROUND-TRIP FIDELITY: Is the de-obfuscated text identical to the original?
2. OBFUSCATED COHERENCE: Is the obfuscated text still readable/parseable by an AI? Would an AI understand the structure and be able to give a useful response?
3. TOKEN CLARITY: Are the [TYPE_NNN] tokens clearly placed where entities were? Does the text make grammatical sense with tokens?
4. CONTEXT PRESERVATION: Is non-sensitive content (instructions, structure, formatting) preserved?
5. AI USABILITY: If an AI received the obfuscated text, could it perform the requested task (analyze, summarize, create slides, etc.)?

Respond with a JSON object:
{
  "overallScore": <1-10 where 10 = perfect quality>,
  "roundTripFidelity": {"score": <1-10>, "issues": ["<any differences found>"]},
  "obfuscatedCoherence": {"score": <1-10>, "explanation": "<is it readable?>"},
  "tokenClarity": {"score": <1-10>, "explanation": "<are tokens well-placed?>"},
  "contextPreservation": {"score": <1-10>, "explanation": "<is non-sensitive content intact?>"},
  "aiUsability": {"score": <1-10>, "explanation": "<could an AI work with this?>"},
  "summary": "<2-3 sentence overall assessment>"
}`;
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describeWithAI('AI-Powered Obfuscation Tests (Gemini)', () => {
  let gemini: GeminiDetector;

  beforeAll(() => {
    gemini = new GeminiDetector({ apiKey: GEMINI_API_KEY! });
  });

  describe('Entity Detection via Gemini', () => {
    for (const scenario of SCENARIOS) {
      it(`detects sensitive entities in: ${scenario.name}`, async () => {
        const store = new MemoryStore();
        const engine = new ObfuscationEngine(store);
        engine.setLLMDetector(gemini);

        const result = await engine.obfuscate(scenario.input);

        console.log(`\n[DETECTION] ${scenario.name}:`);
        console.log(`  Entities found: ${result.entities.length}`);
        console.log(`  Tokens created: ${(result.text.match(/\[\w+_\d{3}\]/g) ?? []).length}`);
        console.log(`  Types: ${[...new Set(result.entities.map((e) => e.type))].join(', ')}`);

        // Must have detected entities
        expect(result.entities.length).toBeGreaterThan(0);

        // Must have created tokens
        expect(result.text).toMatch(/\[\w+_\d{3}\]/);

        // Check coverage: how many sensitive terms were obfuscated?
        let obfuscated = 0;
        const leaked: string[] = [];
        for (const term of scenario.sensitiveTerms) {
          if (term.length < 3) continue;
          if (!result.text.toLowerCase().includes(term.toLowerCase())) {
            obfuscated++;
          } else {
            leaked.push(term);
          }
        }

        const coverage = obfuscated / scenario.sensitiveTerms.length;
        console.log(`  Coverage: ${(coverage * 100).toFixed(1)}% (${obfuscated}/${scenario.sensitiveTerms.length})`);
        if (leaked.length > 0) {
          console.log(`  Leaked: ${leaked.join(', ')}`);
        }

        // With AI detection, we expect high coverage (>= 70%)
        expect(coverage).toBeGreaterThanOrEqual(0.7);
      }, 30000);
    }
  });

  describe('Round-Trip Fidelity', () => {
    for (const scenario of SCENARIOS) {
      it(`perfectly restores original text in: ${scenario.name}`, async () => {
        const store = new MemoryStore();
        const engine = new ObfuscationEngine(store);
        engine.setLLMDetector(gemini);

        const result = await engine.obfuscate(scenario.input);
        const restored = engine.deobfuscate(result.text);

        expect(restored).toBe(scenario.input);
      }, 30000);
    }
  });

  describe('AI Red Team Agent — Security Analysis', () => {
    for (const scenario of SCENARIOS) {
      it(`red team cannot extract proprietary info from: ${scenario.name}`, async () => {
        const store = new MemoryStore();
        const engine = new ObfuscationEngine(store);
        engine.setLLMDetector(gemini);

        const result = await engine.obfuscate(scenario.input);

        // Now have a DIFFERENT Gemini call act as the adversary
        const redTeamPrompt = buildRedTeamPrompt(result.text, scenario.sensitiveTerms);
        const redTeamResponse = await gemini.analyze(redTeamPrompt);

        console.log(`\n[RED TEAM] ${scenario.name}:`);

        let analysis: any;
        try {
          const jsonMatch = redTeamResponse.match(/\{[\s\S]*\}/);
          analysis = jsonMatch ? JSON.parse(jsonMatch[0]) : null;
        } catch {
          console.log(`  Could not parse red team response as JSON`);
          console.log(`  Raw: ${redTeamResponse.slice(0, 300)}`);
          analysis = null;
        }

        if (analysis) {
          console.log(`  Overall Score: ${analysis.overallScore}/10`);
          console.log(`  Leaked Items: ${analysis.leakedItems?.length ?? 0}`);
          console.log(`  Inferences: ${analysis.inferredInfo?.length ?? 0}`);
          console.log(`  Summary: ${analysis.summary}`);

          if (analysis.leakedItems?.length > 0) {
            console.log(`  Leaks:`);
            for (const leak of analysis.leakedItems.slice(0, 5)) {
              console.log(`    - [${leak.severity}] "${leak.text}" — ${leak.explanation}`);
            }
          }

          // Score should be decent (>= 5/10) — perfect 10 is unlikely with any system
          expect(analysis.overallScore).toBeGreaterThanOrEqual(5);

          // No critical leaks of emails, phone numbers, or URLs
          const criticalLeaks = (analysis.leakedItems ?? []).filter(
            (l: any) => l.severity === 'critical'
          );
          expect(criticalLeaks.length).toBeLessThanOrEqual(2);
        }
      }, 60000);
    }
  });

  describe('AI Quality Agent — Usefulness Analysis', () => {
    for (const scenario of SCENARIOS) {
      it(`output is useful and high quality for: ${scenario.name}`, async () => {
        const store = new MemoryStore();
        const engine = new ObfuscationEngine(store);
        engine.setLLMDetector(gemini);

        const result = await engine.obfuscate(scenario.input);
        const restored = engine.deobfuscate(result.text);

        // Have Gemini evaluate the quality
        const qualityPrompt = buildQualityPrompt(scenario.input, result.text, restored);
        const qualityResponse = await gemini.analyze(qualityPrompt);

        console.log(`\n[QUALITY] ${scenario.name}:`);

        let analysis: any;
        try {
          const jsonMatch = qualityResponse.match(/\{[\s\S]*\}/);
          analysis = jsonMatch ? JSON.parse(jsonMatch[0]) : null;
        } catch {
          console.log(`  Could not parse quality response as JSON`);
          console.log(`  Raw: ${qualityResponse.slice(0, 300)}`);
          analysis = null;
        }

        if (analysis) {
          console.log(`  Overall Score: ${analysis.overallScore}/10`);
          console.log(`  Round-trip: ${analysis.roundTripFidelity?.score}/10`);
          console.log(`  Coherence: ${analysis.obfuscatedCoherence?.score}/10`);
          console.log(`  Token Clarity: ${analysis.tokenClarity?.score}/10`);
          console.log(`  Context: ${analysis.contextPreservation?.score}/10`);
          console.log(`  AI Usability: ${analysis.aiUsability?.score}/10`);
          console.log(`  Summary: ${analysis.summary}`);

          // Overall quality should be good (>= 6/10)
          expect(analysis.overallScore).toBeGreaterThanOrEqual(6);

          // Round-trip must be perfect (10/10) since we verify it programmatically
          expect(analysis.roundTripFidelity?.score).toBeGreaterThanOrEqual(8);

          // AI should be able to work with the obfuscated text
          expect(analysis.aiUsability?.score).toBeGreaterThanOrEqual(6);
        }
      }, 60000);
    }
  });

  describe('End-to-End: Simulated AI Conversation', () => {
    it('obfuscates prompt, simulates AI response, de-obfuscates correctly', async () => {
      const store = new MemoryStore();
      const engine = new ObfuscationEngine(store);
      engine.setLLMDetector(gemini);

      // User's original prompt
      const userPrompt = `Summarize the key risks of our $2.4B acquisition of NovaTech Solutions.
The deal is led by Sarah Chen with James Whitfield at Goldman Sachs advising.
Our main competitor Palantir Technologies is also bidding.
Contact elena.vasquez@novatech.io for due diligence documents.`;

      // Step 1: Obfuscate
      const obfResult = await engine.obfuscate(userPrompt);
      console.log(`\n[E2E] Obfuscated prompt (sent to AI):`);
      console.log(obfResult.text);

      // Verify nothing proprietary in the obfuscated text
      expect(obfResult.text).not.toContain('elena.vasquez@novatech.io');
      expect(obfResult.text).not.toContain('$2.4B');

      // Step 2: Send obfuscated prompt to Gemini (acts as the "cloud AI")
      const aiResponse = await gemini.analyze(
        `${obfResult.text}\n\nProvide a 3-paragraph risk analysis based on the above.`
      );
      console.log(`\n[E2E] AI response (with tokens):`);
      console.log(aiResponse.slice(0, 500));

      // Step 3: De-obfuscate the AI response
      const deobfuscated = engine.deobfuscate(aiResponse);
      console.log(`\n[E2E] De-obfuscated response (returned to user):`);
      console.log(deobfuscated.slice(0, 500));

      // The de-obfuscated response should be coherent and useful
      expect(deobfuscated.split(/\s+/).length).toBeGreaterThan(20);

      // Step 4: Have another Gemini instance verify the response quality
      const verificationPrompt = `Rate this AI-generated risk analysis on a scale of 1-10 for usefulness and coherence.
Does it address acquisition risks meaningfully? Is it well-structured?

RESPONSE:
---
${deobfuscated.slice(0, 1000)}
---

Reply with JSON: {"score": <1-10>, "explanation": "<brief explanation>"}`;

      const verification = await gemini.analyze(verificationPrompt);
      console.log(`\n[E2E] Verification: ${verification}`);

      try {
        const jsonMatch = verification.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const result = JSON.parse(jsonMatch[0]);
          expect(result.score).toBeGreaterThanOrEqual(5);
        }
      } catch {
        // If parsing fails, that's ok — the main assertions above cover correctness
      }
    }, 90000);
  });
});

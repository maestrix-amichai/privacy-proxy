import { describe, it, expect, beforeEach } from 'vitest';
import { ObfuscationEngine, type LLMDetector } from '../engine.js';
import type { DetectedEntity, EntityType, ObfuscationStore } from '../types.js';
import { ALL_SCENARIOS, type MockScenario } from './mock-data.js';

/** In-memory store for tests (no SQLite dependency). */
class MemoryStore implements ObfuscationStore {
  private mappings = new Map<EntityType, Map<string, string>>();
  private counters = new Map<EntityType, number>();

  loadAllMappings(): Map<EntityType, Map<string, string>> {
    return new Map(this.mappings);
  }

  getMapping(originalValue: string, entityType: EntityType): string | null {
    return this.mappings.get(entityType)?.get(originalValue) ?? null;
  }

  saveMapping(originalValue: string, entityType: EntityType, token: string, _detectedBy: 'heuristic' | 'llm' | 'manual'): void {
    if (!this.mappings.has(entityType)) {
      this.mappings.set(entityType, new Map());
    }
    this.mappings.get(entityType)!.set(originalValue, token);
    const num = parseInt(token.match(/(\d+)/)?.[1] ?? '0');
    const cur = this.counters.get(entityType) ?? 0;
    if (num > cur) this.counters.set(entityType, num);
  }

  getMaxCounter(entityType: EntityType): number {
    return this.counters.get(entityType) ?? 0;
  }
}

/** Mock LLM detector that simulates Ollama finding additional entities. */
class MockLLMDetector implements LLMDetector {
  private extraEntities: DetectedEntity[];

  constructor(extraEntities: DetectedEntity[] = []) {
    this.extraEntities = extraEntities;
  }

  async detectEntities(_text: string, _knownEntities: string[]): Promise<DetectedEntity[]> {
    return this.extraEntities;
  }
}

describe('ObfuscationEngine', () => {
  let store: MemoryStore;
  let engine: ObfuscationEngine;

  beforeEach(() => {
    store = new MemoryStore();
    engine = new ObfuscationEngine(store);
  });

  describe('Basic obfuscation', () => {
    it('returns empty result for empty input', async () => {
      const result = await engine.obfuscate('');
      expect(result.text).toBe('');
      expect(result.entities).toHaveLength(0);
    });

    it('obfuscates emails with [EMAIL_NNN] tokens', async () => {
      const result = await engine.obfuscate('Contact john@example.com for info.');
      expect(result.text).not.toContain('john@example.com');
      expect(result.text).toMatch(/\[EMAIL_\d{3}\]/);
      expect(result.entities.length).toBeGreaterThanOrEqual(1);
    });

    it('obfuscates phone numbers', async () => {
      const result = await engine.obfuscate('Call (512) 555-0147 now.');
      expect(result.text).not.toContain('(512) 555-0147');
      expect(result.text).toMatch(/\[PHONE_\d{3}\]/);
    });

    it('obfuscates URLs', async () => {
      const result = await engine.obfuscate('Visit https://secret.corp.com/internal for details.');
      expect(result.text).not.toContain('https://secret.corp.com/internal');
      expect(result.text).toMatch(/\[URL_\d{3}\]/);
    });

    it('obfuscates financial amounts', async () => {
      const result = await engine.obfuscate('The deal is worth $2.4B in total.');
      expect(result.text).not.toContain('$2.4B');
      expect(result.text).toMatch(/\[FINANCIAL_\d{3}\]/);
    });

    it('preserves non-sensitive text', async () => {
      const result = await engine.obfuscate('Contact john@example.com for info.');
      expect(result.text).toContain('Contact');
      expect(result.text).toContain('for info.');
    });
  });

  describe('Token consistency', () => {
    it('assigns same token for repeated entity', async () => {
      const text = 'Email john@example.com and then email john@example.com again.';
      const result = await engine.obfuscate(text);
      const tokens = result.text.match(/\[EMAIL_\d{3}\]/g) ?? [];
      expect(tokens.length).toBe(2);
      expect(tokens[0]).toBe(tokens[1]);
    });

    it('assigns different tokens for different entities', async () => {
      const result = await engine.obfuscate('Contact alice@test.com and bob@test.com please.');
      const tokens = result.text.match(/\[EMAIL_\d{3}\]/g) ?? [];
      expect(tokens.length).toBe(2);
      expect(tokens[0]).not.toBe(tokens[1]);
    });

    it('persists mappings across obfuscation calls', async () => {
      const r1 = await engine.obfuscate('Email alice@test.com please.');
      const r2 = await engine.obfuscate('Also email alice@test.com later.');
      const token1 = r1.text.match(/\[EMAIL_\d{3}\]/)?.[0];
      const token2 = r2.text.match(/\[EMAIL_\d{3}\]/)?.[0];
      expect(token1).toBe(token2);
    });
  });

  describe('De-obfuscation', () => {
    it('round-trips: obfuscate then de-obfuscate restores original', async () => {
      const original = 'Send to alice@test.com and bob@test.com please.';
      await engine.obfuscate(original);
      const obf = await engine.obfuscate(original);
      const restored = engine.deobfuscate(obf.text);
      expect(restored).toBe(original);
    });

    it('de-obfuscates structured objects', async () => {
      await engine.obfuscate('Contact alice@test.com for details.');
      const obfResult = await engine.obfuscate('Contact alice@test.com for details.');
      const structured = {
        slide: { title: obfResult.text, bullets: [obfResult.text] },
        nested: [{ content: obfResult.text }],
      };
      const restored = engine.deobfuscateStructured(structured) as any;
      expect(restored.slide.title).toContain('alice@test.com');
      expect(restored.slide.bullets[0]).toContain('alice@test.com');
      expect(restored.nested[0].content).toContain('alice@test.com');
    });
  });

  describe('LLM detection integration', () => {
    it('merges LLM-detected entities with heuristic entities', async () => {
      // Use a term the heuristic won't catch so the LLM detection is the sole source
      const llm = new MockLLMDetector([
        { text: 'Nextera', type: 'ORG', confidence: 0.9, startIndex: 18, endIndex: 25, detectedBy: 'llm' },
      ]);
      engine.setLLMDetector(llm);
      const result = await engine.obfuscate('the offices of the Nextera campus today.');
      expect(result.entities.some((e) => e.text === 'Nextera')).toBe(true);
      expect(result.text).not.toContain('Nextera');
      expect(result.text).toMatch(/\[ORG_\d{3}\]/);
    });

    it('respects confidence threshold for LLM entities', async () => {
      const engineWithThreshold = new ObfuscationEngine(store, { llmConfidenceThreshold: 0.8 });
      const llm = new MockLLMDetector([
        { text: 'SomeOrg', type: 'ORG', confidence: 0.5, startIndex: 5, endIndex: 12, detectedBy: 'llm' },
      ]);
      engineWithThreshold.setLLMDetector(llm);
      const result = await engineWithThreshold.obfuscate('The  SomeOrg team is great.');
      // Low confidence should be filtered out
      expect(result.entities.some((e) => e.text === 'SomeOrg')).toBe(false);
    });
  });

  describe('Config overrides', () => {
    it('alwaysObfuscate forces obfuscation of specified terms', async () => {
      const customEngine = new ObfuscationEngine(store, {
        alwaysObfuscate: ['Project Phoenix'],
      });
      const result = await customEngine.obfuscate('We are starting Project Phoenix next week.');
      expect(result.text).not.toContain('Project Phoenix');
      // May be detected as CUSTOM (alwaysObfuscate) or PERSON (heuristic) — either is acceptable
      expect(result.text).toMatch(/\[(?:CUSTOM|PERSON)_\d{3}\]/);
    });

    it('neverObfuscate prevents obfuscation of specified terms', async () => {
      const customEngine = new ObfuscationEngine(store, {
        neverObfuscate: ['john@example.com'],
      });
      const result = await customEngine.obfuscate('Contact john@example.com for info.');
      expect(result.text).toContain('john@example.com');
    });
  });

  describe('Full scenario obfuscation', () => {
    function assertNoSensitiveTermsLeaked(scenario: MockScenario, obfuscatedText: string) {
      const leaked: string[] = [];
      for (const term of scenario.sensitiveTerms) {
        // Check case-insensitive, but skip very short terms and financial amounts
        // that might partially match (e.g. "$1M" inside "$1.2M")
        if (term.length < 4) continue;
        if (obfuscatedText.toLowerCase().includes(term.toLowerCase())) {
          leaked.push(term);
        }
      }
      return leaked;
    }

    for (const scenario of ALL_SCENARIOS) {
      it(`obfuscates proprietary data in: ${scenario.name}`, async () => {
        const result = await engine.obfuscate(scenario.input);

        // Should have detected entities
        expect(result.entities.length).toBeGreaterThan(0);

        // Should contain tokens
        expect(result.text).toMatch(/\[\w+_\d{3}\]/);

        // Check that sensitive terms are obfuscated
        const leaked = assertNoSensitiveTermsLeaked(scenario, result.text);
        // Report which terms leaked (some may be expected for heuristic-only)
        // The goal is that most sensitive data is caught
        const coverage = 1 - (leaked.length / scenario.sensitiveTerms.length);
        expect(coverage).toBeGreaterThanOrEqual(0.3); // At least 30% coverage with heuristics alone

        // De-obfuscation should restore original text
        const restored = engine.deobfuscate(result.text);
        expect(restored).toBe(scenario.input);
      });
    }
  });

  describe('Obfuscation quality — no information leakage', () => {
    it('tokens have no semantic relationship to original values', async () => {
      const result = await engine.obfuscate(
        'CEO Margaret Liu at margaret.liu@acmecorp.com runs Acme Corporation worth $3.2B.'
      );
      // Tokens should be opaque [TYPE_NNN] — no part of the original value should appear
      const tokens = result.text.match(/\[\w+_\d{3}\]/g) ?? [];
      for (const token of tokens) {
        // Token should only contain TYPE and numbers, no original text fragments
        expect(token).toMatch(/^\[\w+_\d{3}\]$/);
        expect(token.toLowerCase()).not.toContain('margaret');
        expect(token.toLowerCase()).not.toContain('acme');
        expect(token.toLowerCase()).not.toContain('liu');
      }
    });
  });
});

import { describe, it, expect } from 'vitest';
import { detectHeuristic } from '../heuristic.js';
import { ALL_SCENARIOS } from './mock-data.js';

describe('Heuristic Detection', () => {
  describe('Email detection', () => {
    it('detects standard email addresses', () => {
      const text = 'Contact us at john.doe@example.com for details.';
      const entities = detectHeuristic(text);
      const emails = entities.filter((e) => e.type === 'EMAIL');
      expect(emails).toHaveLength(1);
      expect(emails[0].text).toBe('john.doe@example.com');
      expect(emails[0].confidence).toBeGreaterThanOrEqual(0.9);
    });

    it('detects multiple emails in text', () => {
      const text = 'Send to alice@corp.com and bob.smith@company.co.uk please.';
      const entities = detectHeuristic(text);
      const emails = entities.filter((e) => e.type === 'EMAIL');
      expect(emails).toHaveLength(2);
    });
  });

  describe('Phone detection', () => {
    it('detects US phone with parentheses', () => {
      const text = 'Call us at (512) 555-0147 for details.';
      const entities = detectHeuristic(text);
      const phones = entities.filter((e) => e.type === 'PHONE');
      expect(phones.length).toBeGreaterThanOrEqual(1);
    });

    it('detects phone with dashes', () => {
      const text = 'Direct line: 408-555-0234 anytime.';
      const entities = detectHeuristic(text);
      const phones = entities.filter((e) => e.type === 'PHONE');
      expect(phones.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('URL detection', () => {
    it('detects https URLs', () => {
      const text = 'Visit https://acmecorp.com/investor-relations for details.';
      const entities = detectHeuristic(text);
      const urls = entities.filter((e) => e.type === 'URL');
      expect(urls).toHaveLength(1);
      expect(urls[0].text).toContain('https://acmecorp.com');
    });

    it('detects http URLs', () => {
      const text = 'API at http://localhost:8787/health is running.';
      const entities = detectHeuristic(text);
      const urls = entities.filter((e) => e.type === 'URL');
      expect(urls).toHaveLength(1);
    });
  });

  describe('Financial detection', () => {
    it('detects dollar amounts with billions', () => {
      const text = 'The purchase price is $2.4B in total.';
      const entities = detectHeuristic(text);
      const financial = entities.filter((e) => e.type === 'FINANCIAL');
      expect(financial.length).toBeGreaterThanOrEqual(1);
      expect(financial.some((e) => e.text.includes('$2.4B'))).toBe(true);
    });

    it('detects dollar amounts with commas', () => {
      const text = 'Salary of $425,000 per year.';
      const entities = detectHeuristic(text);
      const financial = entities.filter((e) => e.type === 'FINANCIAL');
      expect(financial.length).toBeGreaterThanOrEqual(1);
    });

    it('detects amounts with currency words', () => {
      const text = 'The contract is worth 500,000 EUR total.';
      const entities = detectHeuristic(text);
      const financial = entities.filter((e) => e.type === 'FINANCIAL');
      expect(financial.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Date detection', () => {
    it('detects written dates', () => {
      const text = 'Meeting is on March 15, 2025 in the conference room.';
      const entities = detectHeuristic(text);
      const dates = entities.filter((e) => e.type === 'DATE');
      expect(dates.length).toBeGreaterThanOrEqual(1);
    });

    it('detects numeric dates', () => {
      const text = 'Scheduled for 2025-03-01 deployment.';
      const entities = detectHeuristic(text);
      const dates = entities.filter((e) => e.type === 'DATE');
      expect(dates.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Person detection', () => {
    it('detects names with title prefixes', () => {
      const text = 'Contact Dr. Elena Vasquez for the report.';
      const entities = detectHeuristic(text);
      const persons = entities.filter((e) => e.type === 'PERSON');
      expect(persons.length).toBeGreaterThanOrEqual(1);
    });

    it('filters false positive names', () => {
      const text = 'The next step is to follow up on the action item.';
      const entities = detectHeuristic(text);
      const persons = entities.filter((e) => e.type === 'PERSON');
      // "Next Step" and "Action Item" should not be detected as persons
      expect(
        persons.every((p) => !['next step', 'action item', 'follow up'].includes(p.text.toLowerCase()))
      ).toBe(true);
    });
  });

  describe('Known entity lookups', () => {
    it('detects pre-registered entities from keyword DB', () => {
      const knownEntities = new Map<string, any>([
        ['Acme Corporation', 'ORG'],
        ['Project Phoenix', 'PROJECT'],
      ]);
      const text = 'The Acme Corporation board approved Project Phoenix last Tuesday.';
      const entities = detectHeuristic(text, knownEntities);
      expect(entities.some((e) => e.text === 'Acme Corporation' && e.type === 'ORG')).toBe(true);
      expect(entities.some((e) => e.text === 'Project Phoenix' && e.type === 'PROJECT')).toBe(true);
    });
  });

  describe('Coverage across scenarios', () => {
    for (const scenario of ALL_SCENARIOS) {
      it(`detects entities in: ${scenario.name}`, () => {
        const entities = detectHeuristic(scenario.input);
        expect(entities.length).toBeGreaterThan(0);

        const detectedTypes = new Set(entities.map((e) => e.type));
        // Heuristic should find at least some of the expected types
        const overlap = scenario.expectedTypes.filter((t) => detectedTypes.has(t as any));
        expect(overlap.length).toBeGreaterThan(0);
      });
    }
  });
});

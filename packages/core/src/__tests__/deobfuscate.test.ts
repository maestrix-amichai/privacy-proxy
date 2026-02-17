import { describe, it, expect } from 'vitest';
import { deobfuscate, deobfuscateStructured } from '../deobfuscate.js';

describe('deobfuscate', () => {
  const tokenMap = new Map([
    ['[PERSON_001]', 'Margaret Liu'],
    ['[ORG_001]', 'Acme Corporation'],
    ['[EMAIL_001]', 'margaret@acme.com'],
    ['[FINANCIAL_001]', '$3.2B'],
    ['[PHONE_001]', '(512) 555-0147'],
    ['[URL_001]', 'https://acme.com/secret'],
    ['[PROJECT_001]', 'Project Phoenix'],
  ]);

  it('replaces single token', () => {
    const result = deobfuscate('[PERSON_001] is the CEO.', tokenMap);
    expect(result).toBe('Margaret Liu is the CEO.');
  });

  it('replaces multiple different tokens', () => {
    const result = deobfuscate(
      '[PERSON_001] runs [ORG_001] and can be reached at [EMAIL_001].',
      tokenMap
    );
    expect(result).toBe('Margaret Liu runs Acme Corporation and can be reached at margaret@acme.com.');
  });

  it('replaces repeated tokens', () => {
    const result = deobfuscate(
      '[ORG_001] is great. I love [ORG_001].',
      tokenMap
    );
    expect(result).toBe('Acme Corporation is great. I love Acme Corporation.');
  });

  it('preserves text without tokens', () => {
    const result = deobfuscate('Hello world, no tokens here.', tokenMap);
    expect(result).toBe('Hello world, no tokens here.');
  });

  it('handles empty text', () => {
    expect(deobfuscate('', tokenMap)).toBe('');
  });

  it('handles empty token map', () => {
    expect(deobfuscate('[PERSON_001] is here.', new Map())).toBe('[PERSON_001] is here.');
  });

  it('handles tokens with special regex characters in values', () => {
    const specialMap = new Map([
      ['[FINANCIAL_001]', '$100.00 (USD)'],
    ]);
    const result = deobfuscate('The price is [FINANCIAL_001].', specialMap);
    expect(result).toBe('The price is $100.00 (USD).');
  });
});

describe('deobfuscateStructured', () => {
  const tokenMap = new Map([
    ['[PERSON_001]', 'Margaret Liu'],
    ['[ORG_001]', 'Acme Corporation'],
    ['[FINANCIAL_001]', '$3.2B'],
  ]);

  it('de-obfuscates nested objects', () => {
    const input = {
      title: '[ORG_001] Overview',
      ceo: { name: '[PERSON_001]', company: '[ORG_001]' },
    };
    const result = deobfuscateStructured(input, tokenMap) as any;
    expect(result.title).toBe('Acme Corporation Overview');
    expect(result.ceo.name).toBe('Margaret Liu');
    expect(result.ceo.company).toBe('Acme Corporation');
  });

  it('de-obfuscates arrays', () => {
    const input = ['[PERSON_001]', '[ORG_001]', '[FINANCIAL_001]'];
    const result = deobfuscateStructured(input, tokenMap) as string[];
    expect(result[0]).toBe('Margaret Liu');
    expect(result[1]).toBe('Acme Corporation');
    expect(result[2]).toBe('$3.2B');
  });

  it('de-obfuscates slide deck structure', () => {
    const slides = {
      slides: [
        { title: '[ORG_001] Pitch', bullets: ['Founded by [PERSON_001]', 'Valued at [FINANCIAL_001]'] },
        { title: 'Financials', bullets: ['Revenue growing fast'] },
      ],
    };
    const result = deobfuscateStructured(slides, tokenMap) as any;
    expect(result.slides[0].title).toBe('Acme Corporation Pitch');
    expect(result.slides[0].bullets[0]).toBe('Founded by Margaret Liu');
    expect(result.slides[0].bullets[1]).toBe('Valued at $3.2B');
    expect(result.slides[1].bullets[0]).toBe('Revenue growing fast');
  });

  it('preserves non-string primitives', () => {
    const input = { count: 42, active: true, items: null };
    const result = deobfuscateStructured(input, tokenMap) as any;
    expect(result.count).toBe(42);
    expect(result.active).toBe(true);
    expect(result.items).toBeNull();
  });
});

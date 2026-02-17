import { describe, it, expect, beforeEach } from 'vitest';
import { Tokenizer } from '../tokenizer.js';
import type { EntityType, ObfuscationStore } from '../types.js';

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

describe('Tokenizer', () => {
  let tokenizer: Tokenizer;
  let store: MemoryStore;

  beforeEach(() => {
    store = new MemoryStore();
    tokenizer = new Tokenizer(store);
  });

  it('generates tokens in [TYPE_NNN] format', () => {
    const token = tokenizer.getOrCreateToken('john@test.com', 'EMAIL');
    expect(token).toBe('[EMAIL_001]');
  });

  it('increments counter for each new entity of the same type', () => {
    const t1 = tokenizer.getOrCreateToken('alice@test.com', 'EMAIL');
    const t2 = tokenizer.getOrCreateToken('bob@test.com', 'EMAIL');
    const t3 = tokenizer.getOrCreateToken('carol@test.com', 'EMAIL');
    expect(t1).toBe('[EMAIL_001]');
    expect(t2).toBe('[EMAIL_002]');
    expect(t3).toBe('[EMAIL_003]');
  });

  it('returns same token for duplicate entity', () => {
    const t1 = tokenizer.getOrCreateToken('alice@test.com', 'EMAIL');
    const t2 = tokenizer.getOrCreateToken('alice@test.com', 'EMAIL');
    expect(t1).toBe(t2);
  });

  it('uses separate counters per entity type', () => {
    const email = tokenizer.getOrCreateToken('alice@test.com', 'EMAIL');
    const person = tokenizer.getOrCreateToken('Alice Smith', 'PERSON');
    const org = tokenizer.getOrCreateToken('Acme Corp', 'ORG');
    expect(email).toBe('[EMAIL_001]');
    expect(person).toBe('[PERSON_001]');
    expect(org).toBe('[ORG_001]');
  });

  it('builds correct reverse map', () => {
    tokenizer.getOrCreateToken('alice@test.com', 'EMAIL');
    tokenizer.getOrCreateToken('Bob Smith', 'PERSON');
    const reverse = tokenizer.getReverseMap();
    expect(reverse.get('[EMAIL_001]')).toBe('alice@test.com');
    expect(reverse.get('[PERSON_001]')).toBe('Bob Smith');
  });

  it('looks up original value from token', () => {
    tokenizer.getOrCreateToken('alice@test.com', 'EMAIL');
    expect(tokenizer.getOriginal('[EMAIL_001]')).toBe('alice@test.com');
    expect(tokenizer.getOriginal('[EMAIL_999]')).toBeNull();
  });

  it('returns all known values', () => {
    tokenizer.getOrCreateToken('alice@test.com', 'EMAIL');
    tokenizer.getOrCreateToken('Bob Smith', 'PERSON');
    tokenizer.getOrCreateToken('Acme Corp', 'ORG');
    const values = tokenizer.getAllKnownValues();
    expect(values).toContain('alice@test.com');
    expect(values).toContain('Bob Smith');
    expect(values).toContain('Acme Corp');
  });

  it('persists to store and reloads', () => {
    tokenizer.getOrCreateToken('alice@test.com', 'EMAIL');

    // Create a new tokenizer with the same store — should load existing mappings
    const tokenizer2 = new Tokenizer(store);
    const token = tokenizer2.getOrCreateToken('alice@test.com', 'EMAIL');
    expect(token).toBe('[EMAIL_001]'); // Same token, loaded from store
  });

  it('trims whitespace from values', () => {
    const t1 = tokenizer.getOrCreateToken('  alice@test.com  ', 'EMAIL');
    const t2 = tokenizer.getOrCreateToken('alice@test.com', 'EMAIL');
    expect(t1).toBe(t2);
  });

  it('handles empty string gracefully', () => {
    const token = tokenizer.getOrCreateToken('', 'EMAIL');
    expect(token).toBe('');
  });
});

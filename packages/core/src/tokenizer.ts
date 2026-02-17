import { EntityType, ObfuscationStore, ALL_ENTITY_TYPES } from './types.js';

/**
 * Token assignment and management.
 * Assigns deterministic [TYPE_NNN] tokens to entities and manages the mapping.
 */
export class Tokenizer {
  private mappings: Map<EntityType, Map<string, string>>;
  private counters: Map<EntityType, number>;
  private reverseMap: Map<string, string>; // token -> original
  private store: ObfuscationStore | null;

  constructor(store?: ObfuscationStore) {
    this.mappings = new Map();
    this.counters = new Map();
    this.reverseMap = new Map();
    this.store = store ?? null;

    // Initialize maps and counters for all entity types
    for (const type of ALL_ENTITY_TYPES) {
      this.mappings.set(type, new Map());
      this.counters.set(type, 0);
    }

    // Load existing mappings from store
    if (this.store) {
      this.loadFromStore();
    }
  }

  private loadFromStore(): void {
    if (!this.store) return;

    const dbMappings = this.store.loadAllMappings();
    for (const [entityType, typeMap] of dbMappings.entries()) {
      this.mappings.set(entityType, typeMap);
      // Build reverse map
      for (const [original, token] of typeMap.entries()) {
        this.reverseMap.set(token, original);
      }
    }

    // Set counters to max values from store
    for (const type of ALL_ENTITY_TYPES) {
      const maxCounter = this.store.getMaxCounter(type);
      this.counters.set(type, maxCounter);
    }
  }

  /**
   * Get or create a token for the given value and entity type.
   * Deterministic: same input always produces the same token.
   */
  getOrCreateToken(value: string, entityType: EntityType, detectedBy: 'heuristic' | 'llm' | 'manual' = 'heuristic'): string {
    const normalized = value.trim();
    if (!normalized) return value;

    const typeMap = this.mappings.get(entityType)!;

    // Check in-memory cache
    if (typeMap.has(normalized)) {
      return typeMap.get(normalized)!;
    }

    // Check persistent store
    if (this.store) {
      const existing = this.store.getMapping(normalized, entityType);
      if (existing) {
        typeMap.set(normalized, existing);
        this.reverseMap.set(existing, normalized);
        return existing;
      }
    }

    // Generate new token
    const counter = (this.counters.get(entityType) ?? 0) + 1;
    this.counters.set(entityType, counter);
    const token = `[${entityType}_${counter.toString().padStart(3, '0')}]`;

    // Store mapping
    typeMap.set(normalized, token);
    this.reverseMap.set(token, normalized);

    if (this.store) {
      this.store.saveMapping(normalized, entityType, token, detectedBy);
    }

    return token;
  }

  /**
   * Look up the original value for a token.
   */
  getOriginal(token: string): string | null {
    return this.reverseMap.get(token) ?? null;
  }

  /**
   * Get the full reverse map (token -> original) for de-obfuscation.
   */
  getReverseMap(): Map<string, string> {
    return new Map(this.reverseMap);
  }

  /**
   * Get all mappings for a specific entity type.
   */
  getMappings(entityType: EntityType): Map<string, string> {
    return new Map(this.mappings.get(entityType) ?? new Map());
  }

  /**
   * Get all known original values across all entity types.
   * Useful for passing to the LLM as "already detected" entities.
   */
  getAllKnownValues(): string[] {
    const values: string[] = [];
    for (const typeMap of this.mappings.values()) {
      for (const original of typeMap.keys()) {
        values.push(original);
      }
    }
    return values;
  }
}

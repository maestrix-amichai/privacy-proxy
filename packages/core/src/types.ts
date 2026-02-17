/**
 * Entity types that the obfuscation engine can detect and tokenize.
 */
export type EntityType =
  | 'PERSON'
  | 'ORG'
  | 'PRODUCT'
  | 'PROJECT'
  | 'COMPETITOR'
  | 'INTERNAL_TERM'
  | 'FINANCIAL'
  | 'GEOGRAPHY'
  | 'EMAIL'
  | 'PHONE'
  | 'URL'
  | 'DATE'
  | 'CUSTOM';

export const ALL_ENTITY_TYPES: EntityType[] = [
  'PERSON', 'ORG', 'PRODUCT', 'PROJECT', 'COMPETITOR',
  'INTERNAL_TERM', 'FINANCIAL', 'GEOGRAPHY', 'EMAIL',
  'PHONE', 'URL', 'DATE', 'CUSTOM',
];

/**
 * A detected entity in the input text.
 */
export interface DetectedEntity {
  /** The exact text matched in the input */
  text: string;
  /** Classification of the entity */
  type: EntityType;
  /** 0.0–1.0 confidence score */
  confidence: number;
  /** Start index in the original text */
  startIndex: number;
  /** End index in the original text */
  endIndex: number;
  /** How this entity was detected */
  detectedBy: 'heuristic' | 'llm' | 'manual';
}

/**
 * A mapping from an original value to its obfuscated token.
 */
export interface ObfuscationMapping {
  entityType: EntityType;
  originalValue: string;
  token: string;
  detectedBy: 'heuristic' | 'llm' | 'manual';
  createdAt: Date;
}

/**
 * Persistence interface for storing and retrieving obfuscation mappings.
 * Implementations can back this with SQLite (local), Supabase (cloud), etc.
 */
export interface ObfuscationStore {
  /** Load all mappings, grouped by entity type */
  loadAllMappings(): Map<EntityType, Map<string, string>>;
  /** Get token for a specific original value */
  getMapping(originalValue: string, entityType: EntityType): string | null;
  /** Save a new mapping */
  saveMapping(originalValue: string, entityType: EntityType, token: string, detectedBy: 'heuristic' | 'llm' | 'manual'): void;
  /** Get the highest counter number for a given entity type */
  getMaxCounter(entityType: EntityType): number;
}

/**
 * Configuration for the obfuscation engine.
 */
export interface ObfuscationConfig {
  /** Which entity types to detect (default: all) */
  enabledTypes?: EntityType[];
  /** Terms that should always be obfuscated regardless of detection */
  alwaysObfuscate?: string[];
  /** Terms that should never be obfuscated */
  neverObfuscate?: string[];
  /** Minimum confidence threshold for LLM-detected entities (default: 0.5) */
  llmConfidenceThreshold?: number;
}

/**
 * Result of an obfuscation operation.
 */
export interface ObfuscationResult {
  /** The obfuscated text */
  text: string;
  /** All entities that were detected and obfuscated */
  entities: DetectedEntity[];
  /** Mapping of tokens to original values (for de-obfuscation) */
  tokenMap: Map<string, string>;
}

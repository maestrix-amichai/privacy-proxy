import { DetectedEntity, EntityType, ObfuscationConfig, ObfuscationResult, ObfuscationStore } from './types.js';
import { detectHeuristic } from './heuristic.js';
import { Tokenizer } from './tokenizer.js';
import { deobfuscate, deobfuscateStructured } from './deobfuscate.js';

/**
 * Interface for LLM-based entity detection.
 * Implemented by the agent package (requires Ollama).
 * The core engine works without it — LLM detection is optional.
 */
export interface LLMDetector {
  detectEntities(text: string, knownEntities: string[]): Promise<DetectedEntity[]>;
}

/**
 * Main Obfuscation Engine.
 *
 * Two-pass detection pipeline:
 * 1. Heuristic pass — regex patterns, known entity lookups (fast, deterministic)
 * 2. LLM pass (optional) — local Ollama model identifies what heuristics missed
 *
 * Then: merge, deduplicate, assign tokens, substitute.
 */
export class ObfuscationEngine {
  private tokenizer: Tokenizer;
  private config: Required<ObfuscationConfig>;
  private llmDetector: LLMDetector | null = null;

  constructor(store?: ObfuscationStore, config?: ObfuscationConfig) {
    this.tokenizer = new Tokenizer(store);
    this.config = {
      enabledTypes: config?.enabledTypes ?? [],
      alwaysObfuscate: config?.alwaysObfuscate ?? [],
      neverObfuscate: config?.neverObfuscate ?? [],
      llmConfidenceThreshold: config?.llmConfidenceThreshold ?? 0.5,
    };
  }

  /**
   * Attach an LLM detector for enhanced entity detection.
   * When set, the engine runs a second detection pass using the local LLM.
   */
  setLLMDetector(detector: LLMDetector): void {
    this.llmDetector = detector;
  }

  /**
   * Obfuscate text — detect entities and replace them with tokens.
   */
  async obfuscate(text: string): Promise<ObfuscationResult> {
    if (!text) {
      return { text: '', entities: [], tokenMap: new Map() };
    }

    // Build known entities map from existing tokenizer state
    const knownEntities = this.buildKnownEntitiesMap();

    // Pass 1: Heuristic detection
    let allEntities = detectHeuristic(text, knownEntities);

    // Pass 2: LLM detection (if available)
    if (this.llmDetector) {
      const alreadyDetectedTexts = allEntities.map((e) => e.text);
      const llmEntities = await this.llmDetector.detectEntities(text, alreadyDetectedTexts);

      // Filter by confidence threshold and enabled types
      const filtered = llmEntities.filter((e) => {
        if (e.confidence < this.config.llmConfidenceThreshold) return false;
        if (this.config.enabledTypes.length > 0 && !this.config.enabledTypes.includes(e.type)) return false;
        return true;
      });

      // Merge: add LLM entities that don't overlap with heuristic entities
      for (const llmEntity of filtered) {
        const overlaps = allEntities.some(
          (e) => llmEntity.startIndex < e.endIndex && llmEntity.endIndex > e.startIndex
        );
        if (!overlaps) {
          allEntities.push(llmEntity);
        }
      }

      // Re-sort by position
      allEntities.sort((a, b) => a.startIndex - b.startIndex);
    }

    // Handle always/never obfuscate lists
    allEntities = this.applyOverrides(text, allEntities);

    // Filter by enabled types (if specified)
    if (this.config.enabledTypes.length > 0) {
      allEntities = allEntities.filter((e) => this.config.enabledTypes.includes(e.type));
    }

    // Assign tokens and substitute
    const tokenMap = new Map<string, string>();
    let result = text;

    // Process from end to start so indices remain valid
    const reversed = [...allEntities].reverse();
    for (const entity of reversed) {
      const token = this.tokenizer.getOrCreateToken(entity.text, entity.type, entity.detectedBy);
      tokenMap.set(token, entity.text);
      result = result.slice(0, entity.startIndex) + token + result.slice(entity.endIndex);
    }

    return { text: result, entities: allEntities, tokenMap };
  }

  /**
   * De-obfuscate text — replace tokens with original values.
   */
  deobfuscate(text: string): string {
    return deobfuscate(text, this.tokenizer.getReverseMap());
  }

  /**
   * De-obfuscate a structured object (JSON, nested objects, arrays).
   */
  deobfuscateStructured(obj: unknown): unknown {
    return deobfuscateStructured(obj, this.tokenizer.getReverseMap());
  }

  /**
   * Get the full reverse map for external de-obfuscation.
   */
  getTokenMap(): Map<string, string> {
    return this.tokenizer.getReverseMap();
  }

  /**
   * Get all known original values (for passing to LLM as context).
   */
  getKnownValues(): string[] {
    return this.tokenizer.getAllKnownValues();
  }

  private buildKnownEntitiesMap(): Map<string, EntityType> {
    const map = new Map<string, EntityType>();
    const allTypes: EntityType[] = [
      'PERSON', 'ORG', 'PRODUCT', 'PROJECT', 'COMPETITOR',
      'INTERNAL_TERM', 'FINANCIAL', 'GEOGRAPHY', 'EMAIL',
      'PHONE', 'URL', 'DATE', 'CUSTOM',
    ];
    for (const type of allTypes) {
      const mappings = this.tokenizer.getMappings(type);
      for (const original of mappings.keys()) {
        map.set(original, type);
      }
    }
    return map;
  }

  private applyOverrides(text: string, entities: DetectedEntity[]): DetectedEntity[] {
    // Remove entities in the never-obfuscate list
    let filtered = entities.filter(
      (e) => !this.config.neverObfuscate.some(
        (term) => e.text.toLowerCase() === term.toLowerCase()
      )
    );

    // Add always-obfuscate terms that weren't detected
    for (const term of this.config.alwaysObfuscate) {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`\\b${escaped}\\b`, 'gi');
      let match: RegExpExecArray | null;
      while ((match = regex.exec(text)) !== null) {
        const alreadyDetected = filtered.some(
          (e) => match!.index >= e.startIndex && match!.index < e.endIndex
        );
        if (!alreadyDetected) {
          filtered.push({
            text: match[0],
            type: 'CUSTOM',
            confidence: 1.0,
            startIndex: match.index,
            endIndex: match.index + match[0].length,
            detectedBy: 'manual',
          });
        }
      }
    }

    filtered.sort((a, b) => a.startIndex - b.startIndex);
    return filtered;
  }
}

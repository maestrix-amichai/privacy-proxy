import { DetectedEntity, EntityType } from './types.js';

/**
 * Heuristic-based entity detection using regex patterns and known-entity lookups.
 * This is Pass 1 of the detection pipeline — fast, deterministic, no LLM needed.
 */

interface HeuristicPattern {
  type: EntityType;
  pattern: RegExp;
  confidence: number;
}

const PATTERNS: HeuristicPattern[] = [
  // EMAIL — high confidence, very specific pattern
  {
    type: 'EMAIL',
    pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    confidence: 0.99,
  },
  // PHONE — various formats
  {
    type: 'PHONE',
    pattern: /\b(?:\+?1[-.\s]?)?(?:\(?\d{3}\)?[-.\s]?)?\d{3}[-.\s]?\d{4}\b/g,
    confidence: 0.9,
  },
  // URL — http(s) URLs
  {
    type: 'URL',
    pattern: /\bhttps?:\/\/[^\s<>"{}|\\^`[\]]+/gi,
    confidence: 0.99,
  },
  // FINANCIAL — dollar amounts with $ sign
  {
    type: 'FINANCIAL',
    pattern: /\$\s?\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?(?:\s?(?:K|M|B|k|m|b|million|billion|thousand))?\b/g,
    confidence: 0.85,
  },
  // FINANCIAL — amounts with currency words
  {
    type: 'FINANCIAL',
    pattern: /\b\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?\s?(?:USD|EUR|GBP|dollars|euros|pounds)\b/gi,
    confidence: 0.85,
  },
  // DATE — various date formats
  {
    type: 'DATE',
    pattern: /\b(?:\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2})\b/g,
    confidence: 0.8,
  },
  // DATE — written dates like "January 15, 2024"
  {
    type: 'DATE',
    pattern: /\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2}(?:,?\s+\d{4})?\b/gi,
    confidence: 0.85,
  },
  // PERSON — "First Last" pattern (capitalized words that look like names)
  // More conservative — requires two adjacent capitalized words not at sentence start
  {
    type: 'PERSON',
    pattern: /(?<=[a-z.,;:!?]\s)[A-Z][a-z]{1,15}\s[A-Z][a-z]{1,20}\b/g,
    confidence: 0.6,
  },
  // PERSON — names after common prefixes
  {
    type: 'PERSON',
    pattern: /\b(?:Mr|Mrs|Ms|Dr|Prof)\.?\s[A-Z][a-z]{1,15}(?:\s[A-Z][a-z]{1,20})?\b/g,
    confidence: 0.85,
  },
];

/**
 * Common words that look like names but aren't (reduce false positives).
 */
const FALSE_POSITIVE_NAMES = new Set([
  'best case', 'next step', 'new business', 'net new',
  'sales cycle', 'decision maker', 'key contact',
  'last updated', 'first call', 'close date',
  'north america', 'south america', 'united states', 'united kingdom',
  'new york', 'san francisco', 'los angeles',
  'vice president', 'chief executive', 'general manager',
  'action item', 'follow up', 'next steps',
]);

/**
 * Run heuristic detection on input text.
 * Returns all entities found by regex patterns.
 */
export function detectHeuristic(text: string, knownEntities?: Map<string, EntityType>): DetectedEntity[] {
  const entities: DetectedEntity[] = [];
  const seen = new Set<string>(); // track "startIndex-endIndex" to deduplicate

  // Pass 1: Known entity lookups (exact match from existing keyword DB)
  if (knownEntities) {
    // Sort by length (longest first) to avoid partial matches
    const sorted = [...knownEntities.entries()].sort((a, b) => b[0].length - a[0].length);
    for (const [value, type] of sorted) {
      const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`\\b${escaped}\\b`, 'gi');
      let match: RegExpExecArray | null;
      while ((match = regex.exec(text)) !== null) {
        const key = `${match.index}-${match.index + match[0].length}`;
        if (!seen.has(key)) {
          seen.add(key);
          entities.push({
            text: match[0],
            type,
            confidence: 1.0,
            startIndex: match.index,
            endIndex: match.index + match[0].length,
            detectedBy: 'heuristic',
          });
        }
      }
    }
  }

  // Pass 2: Pattern-based detection
  for (const { type, pattern, confidence } of PATTERNS) {
    // Reset regex state
    const regex = new RegExp(pattern.source, pattern.flags);
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const key = `${match.index}-${match.index + match[0].length}`;

      // Skip if overlapping with an already-detected entity
      if (seen.has(key)) continue;

      // Skip false positives for PERSON type
      if (type === 'PERSON' && FALSE_POSITIVE_NAMES.has(match[0].toLowerCase())) {
        continue;
      }

      // Check if this overlaps with any existing entity
      const overlaps = entities.some(
        (e) => match!.index < e.endIndex && match!.index + match![0].length > e.startIndex
      );
      if (overlaps) continue;

      seen.add(key);
      entities.push({
        text: match[0],
        type,
        confidence,
        startIndex: match.index,
        endIndex: match.index + match[0].length,
        detectedBy: 'heuristic',
      });
    }
  }

  // Sort by position in text
  entities.sort((a, b) => a.startIndex - b.startIndex);
  return entities;
}

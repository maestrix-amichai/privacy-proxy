import type { DetectedEntity, EntityType } from '@privacy-proxy/core';
import type { LLMDetector } from '@privacy-proxy/core';
import { OllamaClient } from './ollama-client.js';

/**
 * LLM-based entity detection using a local Ollama model.
 * This is Pass 2 of the detection pipeline — catches what heuristics miss.
 */

interface LLMEntityResponse {
  text: string;
  type: string;
  confidence: number;
}

const VALID_TYPES = new Set<string>([
  'PERSON', 'ORG', 'PRODUCT', 'PROJECT', 'COMPETITOR',
  'INTERNAL_TERM', 'FINANCIAL', 'GEOGRAPHY', 'EMAIL',
  'PHONE', 'URL', 'DATE', 'CUSTOM',
]);

function buildDetectionPrompt(text: string, knownEntities: string[]): string {
  const knownList = knownEntities.length > 0
    ? knownEntities.join(', ')
    : '(none)';

  return `You are a privacy analyst. Identify ALL sensitive or identifying information in the text below that should be anonymized before sending to an external AI service.

Categories:
- PERSON: People's names (first, last, full names, nicknames)
- ORG: Company or organization names (including divisions, brands, subsidiaries)
- PRODUCT: Product or service names (internal or external)
- PROJECT: Internal project codenames or initiative names
- COMPETITOR: Competitor company or product names
- INTERNAL_TERM: Internal jargon, acronyms, or terminology unique to a company
- FINANCIAL: Specific monetary amounts, contract values, pricing, revenue figures
- GEOGRAPHY: Specific office locations, addresses, regional identifiers
- EMAIL: Email addresses
- PHONE: Phone numbers
- URL: URLs or domain names

Already detected (skip these): ${knownList}

TEXT:
---
${text}
---

Respond ONLY with a valid JSON array. Each item must have "text" (exact text as it appears), "type" (one of the categories above), and "confidence" (0.0 to 1.0).
If nothing additional is found, respond with: []

Example response:
[{"text": "Acme Corp", "type": "ORG", "confidence": 0.95}, {"text": "Project Phoenix", "type": "PROJECT", "confidence": 0.8}]`;
}

/**
 * Parse the LLM response into structured entities.
 * Handles malformed JSON gracefully.
 */
function parseLLMResponse(response: string, sourceText: string): DetectedEntity[] {
  let parsed: LLMEntityResponse[];

  try {
    // Try to extract JSON array from the response
    const jsonMatch = response.match(/\[[\s\S]*\]/);
    if (!jsonMatch) return [];
    parsed = JSON.parse(jsonMatch[0]);
  } catch {
    // If JSON parsing fails, try to extract individual objects
    const objectMatches = response.matchAll(/\{[^}]+\}/g);
    parsed = [];
    for (const match of objectMatches) {
      try {
        parsed.push(JSON.parse(match[0]));
      } catch {
        continue;
      }
    }
  }

  if (!Array.isArray(parsed)) return [];

  const entities: DetectedEntity[] = [];
  for (const item of parsed) {
    if (!item.text || !item.type) continue;

    // Validate entity type
    const type = item.type.toUpperCase();
    if (!VALID_TYPES.has(type)) continue;

    // Find the entity in the source text to get accurate indices
    const index = sourceText.indexOf(item.text);
    if (index === -1) {
      // Try case-insensitive search
      const lowerSource = sourceText.toLowerCase();
      const lowerText = item.text.toLowerCase();
      const ciIndex = lowerSource.indexOf(lowerText);
      if (ciIndex === -1) continue;

      entities.push({
        text: sourceText.slice(ciIndex, ciIndex + item.text.length),
        type: type as EntityType,
        confidence: typeof item.confidence === 'number' ? item.confidence : 0.7,
        startIndex: ciIndex,
        endIndex: ciIndex + item.text.length,
        detectedBy: 'llm',
      });
    } else {
      entities.push({
        text: item.text,
        type: type as EntityType,
        confidence: typeof item.confidence === 'number' ? item.confidence : 0.7,
        startIndex: index,
        endIndex: index + item.text.length,
        detectedBy: 'llm',
      });
    }
  }

  return entities;
}

export class LLMEntityDetector implements LLMDetector {
  private client: OllamaClient;

  constructor(client: OllamaClient) {
    this.client = client;
  }

  /**
   * Detect entities in text using the local LLM.
   * Returns entities not already in the knownEntities list.
   */
  async detectEntities(text: string, knownEntities: string[]): Promise<DetectedEntity[]> {
    if (!text.trim()) return [];

    // Check if Ollama is available
    const available = await this.client.isAvailable();
    if (!available) {
      console.warn('[LLMEntityDetector] Ollama is not available, skipping LLM detection');
      return [];
    }

    const prompt = buildDetectionPrompt(text, knownEntities);

    try {
      const response = await this.client.generate(prompt, { temperature: 0 });
      const entities = parseLLMResponse(response, text);

      // Filter out entities that match known entities (case-insensitive)
      const knownSet = new Set(knownEntities.map((e) => e.toLowerCase()));
      return entities.filter((e) => !knownSet.has(e.text.toLowerCase()));
    } catch (error) {
      console.error('[LLMEntityDetector] Error during LLM detection:', error);
      return [];
    }
  }
}

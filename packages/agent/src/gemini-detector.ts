import type { DetectedEntity, EntityType } from '@privacy-proxy/core';
import type { LLMDetector } from '@privacy-proxy/core';

/**
 * LLM-based entity detection using Google Gemini API.
 * This can be used instead of or alongside the Ollama-based detector.
 */

interface GeminiConfig {
  apiKey: string;
  model?: string;
  timeoutMs?: number;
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
- PERSON: People's names (first, last, full names, titles + names)
- ORG: Company or organization names (including divisions, brands, subsidiaries)
- PRODUCT: Product or service names (internal or external)
- PROJECT: Internal project codenames or initiative names
- COMPETITOR: Competitor company or product names
- INTERNAL_TERM: Internal jargon, acronyms, or terminology unique to a company
- FINANCIAL: Specific monetary amounts, contract values, pricing, revenue figures (e.g. $2.4B, $425,000)
- GEOGRAPHY: Specific office locations, addresses, regional identifiers
- EMAIL: Email addresses
- PHONE: Phone numbers (any format)
- URL: URLs or domain names (including internal URLs)
- DATE: Specific dates

Already detected (skip these): ${knownList}

TEXT:
---
${text}
---

Respond ONLY with a valid JSON array. Each item must have "text" (exact text as it appears in the input — match case and spacing exactly), "type" (one of the categories above), and "confidence" (0.0 to 1.0).
If nothing additional is found, respond with: []

Important: Match the EXACT text as it appears. Do not modify capitalization or spacing.`;
}

interface LLMEntityResponse {
  text: string;
  type: string;
  confidence: number;
}

function parseLLMResponse(response: string, sourceText: string): DetectedEntity[] {
  let parsed: LLMEntityResponse[];

  try {
    const jsonMatch = response.match(/\[[\s\S]*\]/);
    if (!jsonMatch) return [];
    parsed = JSON.parse(jsonMatch[0]);
  } catch {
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

    const type = item.type.toUpperCase();
    if (!VALID_TYPES.has(type)) continue;

    // Find ALL occurrences in the source text
    let searchFrom = 0;
    while (searchFrom < sourceText.length) {
      const index = sourceText.indexOf(item.text, searchFrom);
      if (index === -1) {
        // Try case-insensitive search on first pass only
        if (searchFrom === 0) {
          const lowerSource = sourceText.toLowerCase();
          const lowerText = item.text.toLowerCase();
          const ciIndex = lowerSource.indexOf(lowerText);
          if (ciIndex !== -1) {
            entities.push({
              text: sourceText.slice(ciIndex, ciIndex + item.text.length),
              type: type as EntityType,
              confidence: typeof item.confidence === 'number' ? item.confidence : 0.7,
              startIndex: ciIndex,
              endIndex: ciIndex + item.text.length,
              detectedBy: 'llm',
            });
          }
        }
        break;
      }

      entities.push({
        text: item.text,
        type: type as EntityType,
        confidence: typeof item.confidence === 'number' ? item.confidence : 0.7,
        startIndex: index,
        endIndex: index + item.text.length,
        detectedBy: 'llm',
      });

      searchFrom = index + item.text.length;
    }
  }

  return entities;
}

export class GeminiDetector implements LLMDetector {
  private apiKey: string;
  private model: string;
  private timeoutMs: number;

  constructor(config: GeminiConfig) {
    this.apiKey = config.apiKey;
    this.model = config.model ?? 'gemini-2.0-flash';
    this.timeoutMs = config.timeoutMs ?? 60000;
  }

  async detectEntities(text: string, knownEntities: string[]): Promise<DetectedEntity[]> {
    if (!text.trim()) return [];

    const prompt = buildDetectionPrompt(text, knownEntities);

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent?key=${this.apiKey}`;

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0,
          maxOutputTokens: 4096,
        },
      }),
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new Error(`Gemini API error: ${response.status} — ${errorText}`);
    }

    const data = await response.json() as any;
    const generatedText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';

    const entities = parseLLMResponse(generatedText, text);

    // Filter out known entities
    const knownSet = new Set(knownEntities.map((e) => e.toLowerCase()));
    return entities.filter((e) => !knownSet.has(e.text.toLowerCase()));
  }

  /**
   * General-purpose Gemini call for analysis (used by test agents).
   */
  async analyze(prompt: string): Promise<string> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent?key=${this.apiKey}`;

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 4096,
        },
      }),
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new Error(`Gemini API error: ${response.status} — ${errorText}`);
    }

    const data = await response.json() as any;
    return data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  }
}

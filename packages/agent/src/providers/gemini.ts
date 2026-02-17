import type { ProviderAdapter } from './base.js';

/**
 * Google Gemini API adapter.
 * Handles the generateContent endpoint format.
 */

function replaceTextInValue(value: unknown, replacements: Map<string, string>): unknown {
  if (typeof value === 'string') {
    let result = value;
    const sorted = [...replacements.entries()].sort((a, b) => b[0].length - a[0].length);
    for (const [original, replacement] of sorted) {
      const escaped = original.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      result = result.replace(new RegExp(escaped, 'g'), replacement);
    }
    return result;
  }
  if (Array.isArray(value)) {
    return value.map((item) => replaceTextInValue(item, replacements));
  }
  if (value !== null && typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      result[k] = replaceTextInValue(v, replacements);
    }
    return result;
  }
  return value;
}

export class GeminiAdapter implements ProviderAdapter {
  name = 'gemini';
  baseUrl = 'https://generativelanguage.googleapis.com';
  supportsStreaming = true;

  extractTextFromRequest(body: any): string[] {
    const texts: string[] = [];

    // Gemini contents format
    if (body.contents && Array.isArray(body.contents)) {
      for (const content of body.contents) {
        if (content.parts && Array.isArray(content.parts)) {
          for (const part of content.parts) {
            if (typeof part.text === 'string') {
              texts.push(part.text);
            }
          }
        }
      }
    }

    // System instruction
    if (body.systemInstruction?.parts) {
      for (const part of body.systemInstruction.parts) {
        if (typeof part.text === 'string') {
          texts.push(part.text);
        }
      }
    }

    return texts;
  }

  buildObfuscatedRequest(body: any, textReplacements: Map<string, string>): any {
    return replaceTextInValue(body, textReplacements) as any;
  }

  extractTextFromResponse(body: any): string[] {
    const texts: string[] = [];

    if (body.candidates && Array.isArray(body.candidates)) {
      for (const candidate of body.candidates) {
        if (candidate.content?.parts && Array.isArray(candidate.content.parts)) {
          for (const part of candidate.content.parts) {
            if (typeof part.text === 'string') {
              texts.push(part.text);
            }
          }
        }
      }
    }

    return texts;
  }

  buildDeobfuscatedResponse(body: any, tokenMap: Map<string, string>): any {
    return replaceTextInValue(body, tokenMap) as any;
  }

  getHeaders(apiKey: string): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    };
  }

  getUrl(requestPath: string): string {
    return `${this.baseUrl}${requestPath}`;
  }
}

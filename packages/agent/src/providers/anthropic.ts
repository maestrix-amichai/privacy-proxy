import type { ProviderAdapter } from './base.js';

/**
 * Anthropic API adapter.
 * Handles the Messages API format.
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

export class AnthropicAdapter implements ProviderAdapter {
  name = 'anthropic';
  baseUrl = 'https://api.anthropic.com';
  supportsStreaming = true;

  extractTextFromRequest(body: any): string[] {
    const texts: string[] = [];

    // System prompt
    if (typeof body.system === 'string') {
      texts.push(body.system);
    } else if (Array.isArray(body.system)) {
      for (const block of body.system) {
        if (block.type === 'text' && typeof block.text === 'string') {
          texts.push(block.text);
        }
      }
    }

    // Messages
    if (body.messages && Array.isArray(body.messages)) {
      for (const msg of body.messages) {
        if (typeof msg.content === 'string') {
          texts.push(msg.content);
        } else if (Array.isArray(msg.content)) {
          for (const block of msg.content) {
            if (block.type === 'text' && typeof block.text === 'string') {
              texts.push(block.text);
            }
          }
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

    if (body.content && Array.isArray(body.content)) {
      for (const block of body.content) {
        if (block.type === 'text' && typeof block.text === 'string') {
          texts.push(block.text);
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
      'x-api-key': apiKey,
      'Content-Type': 'application/json',
      'anthropic-version': '2023-06-01',
    };
  }

  getUrl(requestPath: string): string {
    return `${this.baseUrl}${requestPath}`;
  }
}

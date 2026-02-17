import type { ProviderAdapter } from './base.js';

/**
 * OpenAI API adapter.
 * Handles chat completions, completions, embeddings, and image generation endpoints.
 */

function replaceTextInValue(value: unknown, replacements: Map<string, string>): unknown {
  if (typeof value === 'string') {
    let result = value;
    // Sort replacements by length (longest first) to avoid partial matches
    const sorted = [...replacements.entries()].sort((a, b) => b[0].length - a[0].length);
    for (const [original, replacement] of sorted) {
      // Global replace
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

export class OpenAIAdapter implements ProviderAdapter {
  name = 'openai';
  baseUrl = 'https://api.openai.com';
  supportsStreaming = true;

  extractTextFromRequest(body: any): string[] {
    const texts: string[] = [];

    // Chat completions: extract from messages
    if (body.messages && Array.isArray(body.messages)) {
      for (const msg of body.messages) {
        if (typeof msg.content === 'string') {
          texts.push(msg.content);
        } else if (Array.isArray(msg.content)) {
          // Multimodal messages (text + image)
          for (const part of msg.content) {
            if (part.type === 'text' && typeof part.text === 'string') {
              texts.push(part.text);
            }
          }
        }
      }
    }

    // Legacy completions: extract prompt
    if (typeof body.prompt === 'string') {
      texts.push(body.prompt);
    } else if (Array.isArray(body.prompt)) {
      texts.push(...body.prompt.filter((p: unknown) => typeof p === 'string'));
    }

    // Embeddings: extract input
    if (typeof body.input === 'string') {
      texts.push(body.input);
    } else if (Array.isArray(body.input)) {
      texts.push(...body.input.filter((i: unknown) => typeof i === 'string'));
    }

    return texts;
  }

  buildObfuscatedRequest(body: any, textReplacements: Map<string, string>): any {
    return replaceTextInValue(body, textReplacements) as any;
  }

  extractTextFromResponse(body: any): string[] {
    const texts: string[] = [];

    // Chat completions response
    if (body.choices && Array.isArray(body.choices)) {
      for (const choice of body.choices) {
        if (choice.message?.content && typeof choice.message.content === 'string') {
          texts.push(choice.message.content);
        }
        // Legacy completions
        if (typeof choice.text === 'string') {
          texts.push(choice.text);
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
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    };
  }

  getUrl(requestPath: string): string {
    return `${this.baseUrl}${requestPath}`;
  }
}

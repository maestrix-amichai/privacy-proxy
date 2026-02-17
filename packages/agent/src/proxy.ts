import { ObfuscationEngine } from '@privacy-proxy/core';
import type { ProviderAdapter } from './providers/base.js';
import { OpenAIAdapter } from './providers/openai.js';
import { AnthropicAdapter } from './providers/anthropic.js';
import { GeminiAdapter } from './providers/gemini.js';
import type { AgentConfig } from './config.js';

/**
 * AI Proxy — intercepts requests, obfuscates sensitive data, forwards to the
 * real AI provider, and de-obfuscates the response.
 */

const PROVIDERS: Record<string, ProviderAdapter> = {
  openai: new OpenAIAdapter(),
  anthropic: new AnthropicAdapter(),
  gemini: new GeminiAdapter(),
};

export interface ProxyRequest {
  /** The request path (e.g., /v1/chat/completions) */
  path: string;
  /** The request body (parsed JSON) */
  body: any;
  /** Optional provider override (header X-Target-Provider) */
  targetProvider?: string;
  /** Optional API key override (header X-API-Key) */
  apiKey?: string;
}

export interface ProxyResponse {
  status: number;
  body: any;
  /** Metadata about what was obfuscated */
  meta: {
    entitiesDetected: number;
    entitiesObfuscated: number;
    provider: string;
    model?: string;
  };
}

export class ProxyHandler {
  private engine: ObfuscationEngine;
  private config: AgentConfig;

  constructor(engine: ObfuscationEngine, config: AgentConfig) {
    this.engine = engine;
    this.config = config;
  }

  /**
   * Handle an incoming proxy request.
   * 1. Extract text from request
   * 2. Obfuscate all text
   * 3. Forward to real provider
   * 4. De-obfuscate response
   * 5. Return to caller
   */
  async handle(req: ProxyRequest): Promise<ProxyResponse> {
    // Determine provider
    const providerName = req.targetProvider ?? this.config.defaultProvider;
    const adapter = PROVIDERS[providerName];
    if (!adapter) {
      return {
        status: 400,
        body: { error: `Unknown provider: ${providerName}. Supported: ${Object.keys(PROVIDERS).join(', ')}` },
        meta: { entitiesDetected: 0, entitiesObfuscated: 0, provider: providerName },
      };
    }

    // Get API key
    const apiKey = req.apiKey ?? this.config.providerKeys[providerName as keyof typeof this.config.providerKeys];
    if (!apiKey) {
      return {
        status: 401,
        body: { error: `No API key configured for ${providerName}. Set it via POST /config or X-API-Key header.` },
        meta: { entitiesDetected: 0, entitiesObfuscated: 0, provider: providerName },
      };
    }

    // Step 1: Extract text from request
    const texts = adapter.extractTextFromRequest(req.body);
    const allText = texts.join('\n\n');

    // Step 2: Obfuscate
    const obfResult = await this.engine.obfuscate(allText);

    // Build text replacement map: original text -> obfuscated text
    // We need to replace original entity values with their tokens in the request
    const textReplacements = new Map<string, string>();
    for (const entity of obfResult.entities) {
      const tokenMap = obfResult.tokenMap;
      // Find the token for this entity
      for (const [token, original] of tokenMap) {
        if (original === entity.text) {
          textReplacements.set(entity.text, token);
          break;
        }
      }
    }

    // Build obfuscated request body
    const obfuscatedBody = adapter.buildObfuscatedRequest(req.body, textReplacements);

    // Step 3: Forward to real provider
    const url = adapter.getUrl(req.path);
    const headers = adapter.getHeaders(apiKey);

    let providerResponse: Response;
    try {
      providerResponse = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(obfuscatedBody),
      });
    } catch (error) {
      return {
        status: 502,
        body: { error: `Failed to reach ${providerName}: ${error instanceof Error ? error.message : String(error)}` },
        meta: { entitiesDetected: obfResult.entities.length, entitiesObfuscated: textReplacements.size, provider: providerName },
      };
    }

    // Step 4: Parse provider response
    let responseBody: any;
    try {
      responseBody = await providerResponse.json();
    } catch {
      const text = await providerResponse.text().catch(() => '');
      return {
        status: providerResponse.status,
        body: { error: `Invalid response from ${providerName}`, raw: text },
        meta: { entitiesDetected: obfResult.entities.length, entitiesObfuscated: textReplacements.size, provider: providerName },
      };
    }

    if (!providerResponse.ok) {
      return {
        status: providerResponse.status,
        body: responseBody,
        meta: { entitiesDetected: obfResult.entities.length, entitiesObfuscated: textReplacements.size, provider: providerName },
      };
    }

    // Step 5: De-obfuscate response
    const reverseMap = this.engine.getTokenMap();
    const deobfuscatedBody = adapter.buildDeobfuscatedResponse(responseBody, reverseMap);

    return {
      status: 200,
      body: deobfuscatedBody,
      meta: {
        entitiesDetected: obfResult.entities.length,
        entitiesObfuscated: textReplacements.size,
        provider: providerName,
        model: req.body.model,
      },
    };
  }
}

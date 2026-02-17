import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ObfuscationEngine } from '@privacy-proxy/core';
import type { EntityType, ObfuscationStore } from '@privacy-proxy/core';
import { ProxyHandler, type ProxyRequest } from '../proxy.js';
import type { AgentConfig } from '../config.js';

/**
 * Integration tests for the full proxy pipeline:
 * request → obfuscate → forward to AI → de-obfuscate → response
 *
 * Uses mocked fetch to simulate AI provider responses.
 */

class MemoryStore implements ObfuscationStore {
  private mappings = new Map<EntityType, Map<string, string>>();
  private counters = new Map<EntityType, number>();

  loadAllMappings(): Map<EntityType, Map<string, string>> {
    return new Map(this.mappings);
  }
  getMapping(originalValue: string, entityType: EntityType): string | null {
    return this.mappings.get(entityType)?.get(originalValue) ?? null;
  }
  saveMapping(originalValue: string, entityType: EntityType, token: string, _d: any): void {
    if (!this.mappings.has(entityType)) this.mappings.set(entityType, new Map());
    this.mappings.get(entityType)!.set(originalValue, token);
    const num = parseInt(token.match(/(\d+)/)?.[1] ?? '0');
    const cur = this.counters.get(entityType) ?? 0;
    if (num > cur) this.counters.set(entityType, num);
  }
  getMaxCounter(entityType: EntityType): number {
    return this.counters.get(entityType) ?? 0;
  }
}

const testConfig: AgentConfig = {
  port: 8787,
  host: '127.0.0.1',
  defaultProvider: 'openai',
  providerKeys: { openai: 'test-key-123' },
  ollama: { endpoint: 'http://localhost:11434', model: 'llama3.2', timeoutMs: 60000 },
  llmDetectionEnabled: false,
  llmConfidenceThreshold: 0.5,
  alwaysObfuscate: ['Project Phoenix', 'Acme Corporation'],
  neverObfuscate: [],
};

describe('ProxyHandler Integration', () => {
  let engine: ObfuscationEngine;
  let handler: ProxyHandler;
  let capturedFetchBody: any;

  beforeEach(() => {
    capturedFetchBody = null;
    const store = new MemoryStore();
    engine = new ObfuscationEngine(store, {
      alwaysObfuscate: testConfig.alwaysObfuscate,
      neverObfuscate: testConfig.neverObfuscate,
    });
    handler = new ProxyHandler(engine, testConfig);

    // Mock global fetch to capture the outbound request and return a mock AI response
    vi.stubGlobal('fetch', async (url: string, init: any) => {
      capturedFetchBody = JSON.parse(init.body);

      // Build a mock response that echoes back the obfuscated content
      const requestContent = capturedFetchBody.messages?.[0]?.content ?? '';
      const mockResponse = {
        id: 'chatcmpl-test',
        choices: [{
          index: 0,
          message: {
            role: 'assistant',
            content: `Based on your request about ${requestContent.slice(0, 100)}, here is my analysis:\n\n` +
              `The data shows positive trends. ` +
              // Echo back any tokens found in the request — simulates AI using the obfuscated terms
              (requestContent.match(/\[\w+_\d{3}\]/g) ?? []).join(', ') +
              ` are the key entities in your query.`,
          },
          finish_reason: 'stop',
        }],
        model: 'gpt-4',
        usage: { prompt_tokens: 50, completion_tokens: 100, total_tokens: 150 },
      };

      return new Response(JSON.stringify(mockResponse), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
  });

  it('obfuscates proprietary data before sending to AI provider', async () => {
    const req: ProxyRequest = {
      path: '/v1/chat/completions',
      body: {
        model: 'gpt-4',
        messages: [{
          role: 'user',
          content: 'Analyze the Q4 deal with Acme Corporation on Project Phoenix. Contact sarah@acme.com for details. Deal is worth $4.8M.',
        }],
      },
    };

    await handler.handle(req);

    // The outbound request (sent to OpenAI) should NOT contain proprietary data
    const sentContent = capturedFetchBody.messages[0].content;
    expect(sentContent).not.toContain('Acme Corporation');
    expect(sentContent).not.toContain('Project Phoenix');
    expect(sentContent).not.toContain('sarah@acme.com');
    expect(sentContent).not.toContain('$4.8M');

    // Should contain tokens instead
    expect(sentContent).toMatch(/\[CUSTOM_\d{3}\]/);   // alwaysObfuscate
    expect(sentContent).toMatch(/\[EMAIL_\d{3}\]/);
    expect(sentContent).toMatch(/\[FINANCIAL_\d{3}\]/);
  });

  it('de-obfuscates AI response back to original data', async () => {
    const req: ProxyRequest = {
      path: '/v1/chat/completions',
      body: {
        model: 'gpt-4',
        messages: [{
          role: 'user',
          content: 'Summarize the Acme Corporation deal. Contact sarah@acme.com.',
        }],
      },
    };

    const response = await handler.handle(req);

    // The response returned to the user should have de-obfuscated tokens
    const responseContent = response.body.choices[0].message.content;
    expect(responseContent).toContain('Acme Corporation');
    expect(responseContent).toContain('sarah@acme.com');
    // Should NOT contain tokens in the response
    expect(responseContent).not.toMatch(/\[CUSTOM_\d{3}\]/);
    expect(responseContent).not.toMatch(/\[EMAIL_\d{3}\]/);
  });

  it('returns metadata about obfuscation', async () => {
    const req: ProxyRequest = {
      path: '/v1/chat/completions',
      body: {
        model: 'gpt-4',
        messages: [{
          role: 'user',
          content: 'Contact john@test.com and jane@test.com about Acme Corporation.',
        }],
      },
    };

    const response = await handler.handle(req);
    expect(response.meta.entitiesDetected).toBeGreaterThanOrEqual(2);
    expect(response.meta.entitiesObfuscated).toBeGreaterThanOrEqual(2);
    expect(response.meta.provider).toBe('openai');
  });

  it('rejects request with unknown provider', async () => {
    const req: ProxyRequest = {
      path: '/v1/chat/completions',
      body: { model: 'gpt-4', messages: [{ role: 'user', content: 'Hello' }] },
      targetProvider: 'unknown-provider',
    };

    const response = await handler.handle(req);
    expect(response.status).toBe(400);
    expect(response.body.error).toContain('Unknown provider');
  });

  it('rejects request with no API key', async () => {
    const noKeyConfig = { ...testConfig, providerKeys: {} };
    const noKeyHandler = new ProxyHandler(engine, noKeyConfig);

    const req: ProxyRequest = {
      path: '/v1/chat/completions',
      body: { model: 'gpt-4', messages: [{ role: 'user', content: 'Hello' }] },
    };

    const response = await noKeyHandler.handle(req);
    expect(response.status).toBe(401);
    expect(response.body.error).toContain('No API key');
  });

  describe('Full scenario: M&A Deal', () => {
    it('obfuscates all deal data and restores it in response', async () => {
      const dealText = `We are acquiring NovaTech Solutions for $2.4B.
The deal is led by Sarah Chen (sarah.chen@acme.com) and James Whitfield at Goldman Sachs.
Competitor Palantir Technologies is also bidding. Project Phoenix is the codename.
Call the deal team at (512) 555-0147 or visit https://acmecorp.com/deals.`;

      const req: ProxyRequest = {
        path: '/v1/chat/completions',
        body: {
          model: 'gpt-4',
          messages: [{ role: 'user', content: dealText }],
        },
      };

      const response = await handler.handle(req);
      const sentContent = capturedFetchBody.messages[0].content;

      // Verify NOTHING proprietary was sent to the AI
      expect(sentContent).not.toContain('sarah.chen@acme.com');
      expect(sentContent).not.toContain('(512) 555-0147');
      expect(sentContent).not.toContain('https://acmecorp.com/deals');
      expect(sentContent).not.toContain('$2.4B');
      expect(sentContent).not.toContain('Project Phoenix');
      expect(sentContent).not.toContain('Acme Corporation');

      // Response should have de-obfuscated data
      expect(response.status).toBe(200);
      const responseContent = response.body.choices[0].message.content;
      // Tokens in the AI response should be replaced with originals
      expect(responseContent).not.toMatch(/\[\w+_\d{3}\]/);
    });
  });

  describe('Full scenario: HR Compensation', () => {
    it('obfuscates all salary data and personal info', async () => {
      const hrText = `Review compensation for Robert Hawkins: $425,000 base, $850,000 bonus.
Contact: robert.hawkins@acmecorp.com, (415) 555-0892.
Competing offer from DeepMind at higher comp.`;

      const req: ProxyRequest = {
        path: '/v1/chat/completions',
        body: {
          model: 'gpt-4',
          messages: [{ role: 'user', content: hrText }],
        },
      };

      await handler.handle(req);
      const sentContent = capturedFetchBody.messages[0].content;

      expect(sentContent).not.toContain('robert.hawkins@acmecorp.com');
      expect(sentContent).not.toContain('$425,000');
      expect(sentContent).not.toContain('$850,000');
      expect(sentContent).not.toContain('(415) 555-0892');
    });
  });

  describe('Multi-message conversations', () => {
    it('obfuscates all messages in a multi-turn conversation', async () => {
      const req: ProxyRequest = {
        path: '/v1/chat/completions',
        body: {
          model: 'gpt-4',
          messages: [
            { role: 'system', content: 'You are analyzing data for Acme Corporation.' },
            { role: 'user', content: 'Our CEO Margaret Liu wants a report on Project Phoenix.' },
            { role: 'assistant', content: 'Sure, I can help with the report.' },
            { role: 'user', content: 'The deal is worth $2.4B. Contact margaret@acme.com.' },
          ],
        },
      };

      await handler.handle(req);
      const sentMessages = capturedFetchBody.messages;

      // All messages should be obfuscated
      for (const msg of sentMessages) {
        expect(msg.content).not.toContain('Acme Corporation');
        expect(msg.content).not.toContain('margaret@acme.com');
      }
    });
  });
});

import { describe, it, expect } from 'vitest';
import { OpenAIAdapter } from '../providers/openai.js';
import { AnthropicAdapter } from '../providers/anthropic.js';
import { GeminiAdapter } from '../providers/gemini.js';

describe('OpenAI Adapter', () => {
  const adapter = new OpenAIAdapter();

  describe('extractTextFromRequest', () => {
    it('extracts text from chat completion messages', () => {
      const body = {
        model: 'gpt-4',
        messages: [
          { role: 'system', content: 'You are a helpful assistant.' },
          { role: 'user', content: 'Analyze the deal for Acme Corp worth $5M.' },
        ],
      };
      const texts = adapter.extractTextFromRequest(body);
      expect(texts).toContain('You are a helpful assistant.');
      expect(texts).toContain('Analyze the deal for Acme Corp worth $5M.');
    });

    it('extracts text from multimodal messages', () => {
      const body = {
        model: 'gpt-4-vision',
        messages: [{
          role: 'user',
          content: [
            { type: 'text', text: 'Describe this image from Acme Corp.' },
            { type: 'image_url', image_url: { url: 'data:image/png;base64,...' } },
          ],
        }],
      };
      const texts = adapter.extractTextFromRequest(body);
      expect(texts).toContain('Describe this image from Acme Corp.');
    });

    it('extracts text from embeddings input', () => {
      const body = { model: 'text-embedding-3-small', input: 'Acme Corp annual report' };
      const texts = adapter.extractTextFromRequest(body);
      expect(texts).toContain('Acme Corp annual report');
    });
  });

  describe('buildObfuscatedRequest', () => {
    it('replaces sensitive text in message content', () => {
      const body = {
        model: 'gpt-4',
        messages: [{ role: 'user', content: 'Analyze Acme Corp deal worth $5M.' }],
      };
      const replacements = new Map([
        ['Acme Corp', '[ORG_001]'],
        ['$5M', '[FINANCIAL_001]'],
      ]);
      const obf = adapter.buildObfuscatedRequest(body, replacements);
      expect(obf.messages[0].content).toBe('Analyze [ORG_001] deal worth [FINANCIAL_001].');
      expect(obf.model).toBe('gpt-4'); // non-text fields preserved
    });
  });

  describe('buildDeobfuscatedResponse', () => {
    it('replaces tokens in response content', () => {
      const body = {
        choices: [{
          message: { role: 'assistant', content: 'The [ORG_001] deal for [FINANCIAL_001] looks good.' },
        }],
      };
      const tokenMap = new Map([
        ['[ORG_001]', 'Acme Corp'],
        ['[FINANCIAL_001]', '$5M'],
      ]);
      const deobf = adapter.buildDeobfuscatedResponse(body, tokenMap);
      expect(deobf.choices[0].message.content).toBe('The Acme Corp deal for $5M looks good.');
    });
  });
});

describe('Anthropic Adapter', () => {
  const adapter = new AnthropicAdapter();

  describe('extractTextFromRequest', () => {
    it('extracts text from Anthropic messages format', () => {
      const body = {
        model: 'claude-3-opus',
        system: 'You help with financial analysis.',
        messages: [
          { role: 'user', content: 'Analyze Acme Corp revenues of $180M.' },
        ],
      };
      const texts = adapter.extractTextFromRequest(body);
      expect(texts).toContain('You help with financial analysis.');
      expect(texts).toContain('Analyze Acme Corp revenues of $180M.');
    });

    it('extracts text from content blocks', () => {
      const body = {
        model: 'claude-3-opus',
        messages: [{
          role: 'user',
          content: [
            { type: 'text', text: 'Review this for Acme Corp.' },
          ],
        }],
      };
      const texts = adapter.extractTextFromRequest(body);
      expect(texts).toContain('Review this for Acme Corp.');
    });
  });
});

describe('Gemini Adapter', () => {
  const adapter = new GeminiAdapter();

  describe('extractTextFromRequest', () => {
    it('extracts text from Gemini contents format', () => {
      const body = {
        contents: [{
          role: 'user',
          parts: [{ text: 'Analyze Acme Corp revenue data.' }],
        }],
      };
      const texts = adapter.extractTextFromRequest(body);
      expect(texts).toContain('Analyze Acme Corp revenue data.');
    });

    it('extracts text from systemInstruction', () => {
      const body = {
        systemInstruction: { parts: [{ text: 'You are a financial analyst.' }] },
        contents: [{
          role: 'user',
          parts: [{ text: 'Review the data.' }],
        }],
      };
      const texts = adapter.extractTextFromRequest(body);
      expect(texts).toContain('You are a financial analyst.');
      expect(texts).toContain('Review the data.');
    });
  });
});

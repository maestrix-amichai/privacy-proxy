import type { OllamaConfig } from './ollama-client.js';

/**
 * Agent configuration.
 */
export interface AgentConfig {
  /** Port for the local proxy server (default: 8787) */
  port: number;
  /** Host to bind to (default: 127.0.0.1) */
  host: string;
  /** Default AI provider to route requests to */
  defaultProvider: 'openai' | 'anthropic' | 'gemini';
  /** API keys for each provider (stored locally) */
  providerKeys: {
    openai?: string;
    anthropic?: string;
    gemini?: string;
  };
  /** Ollama configuration for local LLM */
  ollama: OllamaConfig;
  /** Whether LLM-based entity detection is enabled */
  llmDetectionEnabled: boolean;
  /** Minimum confidence threshold for LLM-detected entities */
  llmConfidenceThreshold: number;
  /** Terms that should always be obfuscated */
  alwaysObfuscate: string[];
  /** Terms that should never be obfuscated */
  neverObfuscate: string[];
}

export const DEFAULT_CONFIG: AgentConfig = {
  port: 8787,
  host: '127.0.0.1',
  defaultProvider: 'openai',
  providerKeys: {},
  ollama: {
    endpoint: 'http://localhost:11434',
    model: 'llama3.2',
    timeoutMs: 60000,
  },
  llmDetectionEnabled: true,
  llmConfidenceThreshold: 0.5,
  alwaysObfuscate: [],
  neverObfuscate: [],
};

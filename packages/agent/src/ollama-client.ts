/**
 * HTTP client for communicating with a local Ollama instance.
 * Ollama API docs: https://github.com/ollama/ollama/blob/main/docs/api.md
 */

export interface OllamaConfig {
  /** Ollama API base URL (default: http://localhost:11434) */
  endpoint: string;
  /** Model to use for entity detection (default: llama3.2) */
  model: string;
  /** Request timeout in milliseconds (default: 60000) */
  timeoutMs: number;
}

export const DEFAULT_OLLAMA_CONFIG: OllamaConfig = {
  endpoint: 'http://localhost:11434',
  model: 'llama3.2',
  timeoutMs: 60000,
};

interface OllamaGenerateRequest {
  model: string;
  prompt: string;
  stream: false;
  options?: {
    temperature?: number;
    num_predict?: number;
  };
}

interface OllamaGenerateResponse {
  model: string;
  response: string;
  done: boolean;
}

interface OllamaModel {
  name: string;
  modified_at: string;
  size: number;
}

export class OllamaClient {
  private config: OllamaConfig;

  constructor(config?: Partial<OllamaConfig>) {
    this.config = { ...DEFAULT_OLLAMA_CONFIG, ...config };
  }

  /**
   * Check if Ollama is running and reachable.
   */
  async isAvailable(): Promise<boolean> {
    try {
      const response = await fetch(`${this.config.endpoint}/api/tags`, {
        signal: AbortSignal.timeout(5000),
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  /**
   * List available models.
   */
  async listModels(): Promise<string[]> {
    const response = await fetch(`${this.config.endpoint}/api/tags`, {
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      throw new Error(`Ollama API error: ${response.status} ${response.statusText}`);
    }
    const data = (await response.json()) as { models: OllamaModel[] };
    return data.models.map((m) => m.name);
  }

  /**
   * Generate a completion from the local LLM.
   * Uses temperature 0 by default for deterministic output.
   */
  async generate(prompt: string, options?: { temperature?: number; maxTokens?: number }): Promise<string> {
    const body: OllamaGenerateRequest = {
      model: this.config.model,
      prompt,
      stream: false,
      options: {
        temperature: options?.temperature ?? 0,
        num_predict: options?.maxTokens ?? 4096,
      },
    };

    const response = await fetch(`${this.config.endpoint}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(this.config.timeoutMs),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(`Ollama API error: ${response.status} ${response.statusText} — ${text}`);
    }

    const data = (await response.json()) as OllamaGenerateResponse;
    return data.response;
  }

  /**
   * Update configuration.
   */
  updateConfig(config: Partial<OllamaConfig>): void {
    Object.assign(this.config, config);
  }

  getConfig(): OllamaConfig {
    return { ...this.config };
  }
}

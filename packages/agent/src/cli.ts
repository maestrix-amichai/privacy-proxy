#!/usr/bin/env node

import { startServer } from './server.js';
import { DEFAULT_CONFIG, type AgentConfig } from './config.js';

/**
 * CLI entry point for the Privacy Proxy Agent.
 *
 * Usage:
 *   privacy-agent start [options]
 *
 * Options:
 *   --port <number>       Port to listen on (default: 8787)
 *   --provider <name>     Default AI provider (openai, anthropic, gemini)
 *   --ollama-model <name> Ollama model for entity detection
 *   --no-llm              Disable LLM-based entity detection
 */

function parseArgs(args: string[]): Partial<AgentConfig> {
  const config: Partial<AgentConfig> = {};

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    if (arg === '--port' && args[i + 1]) {
      config.port = parseInt(args[++i], 10);
    } else if (arg === '--provider' && args[i + 1]) {
      config.defaultProvider = args[++i] as AgentConfig['defaultProvider'];
    } else if (arg === '--ollama-model' && args[i + 1]) {
      config.ollama = { ...DEFAULT_CONFIG.ollama, model: args[++i] };
    } else if (arg === '--ollama-endpoint' && args[i + 1]) {
      config.ollama = { ...DEFAULT_CONFIG.ollama, ...(config.ollama ?? {}), endpoint: args[++i] };
    } else if (arg === '--no-llm') {
      config.llmDetectionEnabled = false;
    } else if (arg === '--help' || arg === '-h') {
      console.log(`
Privacy Proxy Agent — AI Privacy Proxy with Local LLM Detection

Usage:
  privacy-agent [options]

Options:
  --port <number>              Port to listen on (default: ${DEFAULT_CONFIG.port})
  --provider <name>            Default AI provider: openai, anthropic, gemini (default: ${DEFAULT_CONFIG.defaultProvider})
  --ollama-model <name>        Ollama model for entity detection (default: ${DEFAULT_CONFIG.ollama.model})
  --ollama-endpoint <url>      Ollama API endpoint (default: ${DEFAULT_CONFIG.ollama.endpoint})
  --no-llm                     Disable LLM-based entity detection (heuristic only)
  --help, -h                   Show this help message

Examples:
  privacy-agent                                  # Start with defaults
  privacy-agent --port 9000                      # Custom port
  privacy-agent --ollama-model mistral           # Use Mistral model
  privacy-agent --no-llm                         # Heuristic detection only

Configure API keys:
  curl -X POST http://localhost:8787/config \\
    -H 'Content-Type: application/json' \\
    -d '{"providerKeys": {"openai": "sk-..."}}'

Then point your AI apps to: http://localhost:8787/v1/...
`);
      process.exit(0);
    }
  }

  return config;
}

const config = parseArgs(process.argv.slice(2));
startServer(config);

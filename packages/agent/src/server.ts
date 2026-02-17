import Fastify from 'fastify';
import { ObfuscationEngine } from '@privacy-proxy/core';
import { SqliteStore } from './sqlite-store.js';
import { OllamaClient } from './ollama-client.js';
import { LLMEntityDetector } from './llm-detector.js';
import { ProxyHandler } from './proxy.js';
import { DEFAULT_CONFIG, type AgentConfig } from './config.js';

/**
 * Privacy Proxy Agent — local HTTP server that intercepts AI requests,
 * obfuscates sensitive data, forwards to the real provider, and de-obfuscates the response.
 */

export async function createServer(configOverrides?: Partial<AgentConfig>) {
  const config: AgentConfig = { ...DEFAULT_CONFIG, ...configOverrides };

  // Initialize components
  const store = new SqliteStore();
  const engine = new ObfuscationEngine(store, {
    alwaysObfuscate: config.alwaysObfuscate,
    neverObfuscate: config.neverObfuscate,
    llmConfidenceThreshold: config.llmConfidenceThreshold,
  });

  // Set up LLM detector if enabled
  if (config.llmDetectionEnabled) {
    const ollama = new OllamaClient(config.ollama);
    const detector = new LLMEntityDetector(ollama);
    engine.setLLMDetector(detector);

    const available = await ollama.isAvailable();
    if (available) {
      console.log(`[agent] Ollama connected at ${config.ollama.endpoint} (model: ${config.ollama.model})`);
    } else {
      console.warn(`[agent] Ollama not available at ${config.ollama.endpoint} — running in heuristic-only mode`);
    }
  }

  const proxy = new ProxyHandler(engine, config);

  // Create Fastify server
  const app = Fastify({ logger: false });

  // --- Health endpoint ---
  app.get('/health', async () => {
    const ollamaAvailable = config.llmDetectionEnabled
      ? await new OllamaClient(config.ollama).isAvailable()
      : false;

    return {
      status: 'ok',
      llmDetection: config.llmDetectionEnabled,
      ollamaAvailable,
      ollamaModel: config.ollama.model,
      mappingCount: store.getMappingCount(),
    };
  });

  // --- Config endpoints ---
  app.get('/config', async () => {
    // Return config without sensitive keys
    return {
      port: config.port,
      host: config.host,
      defaultProvider: config.defaultProvider,
      providerKeys: {
        openai: config.providerKeys.openai ? '***configured***' : null,
        anthropic: config.providerKeys.anthropic ? '***configured***' : null,
        gemini: config.providerKeys.gemini ? '***configured***' : null,
      },
      ollama: config.ollama,
      llmDetectionEnabled: config.llmDetectionEnabled,
      llmConfidenceThreshold: config.llmConfidenceThreshold,
    };
  });

  app.post('/config', async (req) => {
    const body = req.body as Partial<AgentConfig>;
    if (body.providerKeys) {
      Object.assign(config.providerKeys, body.providerKeys);
    }
    if (body.defaultProvider) config.defaultProvider = body.defaultProvider;
    if (body.ollama) Object.assign(config.ollama, body.ollama);
    if (typeof body.llmDetectionEnabled === 'boolean') {
      config.llmDetectionEnabled = body.llmDetectionEnabled;
    }
    if (body.alwaysObfuscate) config.alwaysObfuscate = body.alwaysObfuscate;
    if (body.neverObfuscate) config.neverObfuscate = body.neverObfuscate;

    return { status: 'ok', message: 'Configuration updated' };
  });

  // --- Mappings endpoint ---
  app.get('/mappings', async () => {
    return {
      total: store.getMappingCount(),
      byType: store.getMappingCountByType(),
      mappings: store.getAllMappings(),
    };
  });

  // --- Standalone obfuscation (no AI call) ---
  app.post('/obfuscate', async (req) => {
    const { text } = req.body as { text: string };
    if (!text) return { error: 'Missing "text" field' };

    const result = await engine.obfuscate(text);
    return {
      obfuscatedText: result.text,
      entitiesDetected: result.entities.length,
      entities: result.entities.map((e) => ({
        text: e.text,
        type: e.type,
        confidence: e.confidence,
        detectedBy: e.detectedBy,
      })),
    };
  });

  // --- Standalone de-obfuscation ---
  app.post('/deobfuscate', async (req) => {
    const { text } = req.body as { text: string };
    if (!text) return { error: 'Missing "text" field' };

    return { deobfuscatedText: engine.deobfuscate(text) };
  });

  // --- AI Proxy endpoints (OpenAI-compatible) ---
  const proxyRoutes = [
    '/v1/chat/completions',
    '/v1/completions',
    '/v1/embeddings',
    '/v1/images/generations',
  ];

  for (const route of proxyRoutes) {
    app.post(route, async (req, reply) => {
      const targetProvider = (req.headers['x-target-provider'] as string) ?? undefined;
      const apiKey = (req.headers['x-api-key'] as string) ?? undefined;

      // Also accept Authorization: Bearer <key> as API key passthrough
      const authHeader = req.headers['authorization'] as string | undefined;
      const bearerKey = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : undefined;

      const result = await proxy.handle({
        path: route,
        body: req.body,
        targetProvider,
        apiKey: apiKey ?? bearerKey,
      });

      // Add obfuscation metadata as response headers
      reply.header('X-Privacy-Proxy-Entities-Detected', String(result.meta.entitiesDetected));
      reply.header('X-Privacy-Proxy-Entities-Obfuscated', String(result.meta.entitiesObfuscated));
      reply.header('X-Privacy-Proxy-Provider', result.meta.provider);

      reply.status(result.status).send(result.body);
    });
  }

  return { app, config, store, engine };
}

/**
 * Start the server.
 */
export async function startServer(configOverrides?: Partial<AgentConfig>): Promise<void> {
  const { app, config } = await createServer(configOverrides);

  try {
    await app.listen({ port: config.port, host: config.host });
    console.log(`[agent] Privacy Proxy Agent running at http://${config.host}:${config.port}`);
    console.log(`[agent] Point your AI apps to http://${config.host}:${config.port}/v1/...`);
    console.log(`[agent] Health check: http://${config.host}:${config.port}/health`);
  } catch (err) {
    console.error('[agent] Failed to start server:', err);
    process.exit(1);
  }
}

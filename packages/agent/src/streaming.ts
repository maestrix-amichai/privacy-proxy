import { ObfuscationEngine } from '@privacy-proxy/core';

/**
 * Streaming response handler for SSE (Server-Sent Events) based AI responses.
 * Buffers streaming chunks, de-obfuscates text content, and re-emits.
 */

/**
 * Process an SSE streaming response from an AI provider.
 * Reads chunks, de-obfuscates tokens, yields de-obfuscated chunks.
 */
export async function* processStreamingResponse(
  response: Response,
  engine: ObfuscationEngine,
  provider: 'openai' | 'anthropic' | 'gemini'
): AsyncGenerator<string> {
  const reader = response.body?.getReader();
  if (!reader) return;

  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        if (!line.trim() || line.trim() === 'data: [DONE]') {
          yield line + '\n';
          continue;
        }

        if (line.startsWith('data: ')) {
          try {
            const json = JSON.parse(line.slice(6));
            const deobfuscated = deobfuscateStreamChunk(json, engine, provider);
            yield `data: ${JSON.stringify(deobfuscated)}\n`;
          } catch {
            // Pass through unparseable lines
            yield line + '\n';
          }
        } else {
          yield line + '\n';
        }
      }
    }

    // Flush remaining buffer
    if (buffer.trim()) {
      yield buffer + '\n';
    }
  } finally {
    reader.releaseLock();
  }
}

function deobfuscateStreamChunk(
  chunk: any,
  engine: ObfuscationEngine,
  provider: string
): any {
  if (provider === 'openai') {
    // OpenAI streaming format: choices[].delta.content
    if (chunk.choices) {
      for (const choice of chunk.choices) {
        if (choice.delta?.content) {
          choice.delta.content = engine.deobfuscate(choice.delta.content);
        }
      }
    }
  } else if (provider === 'anthropic') {
    // Anthropic streaming: content_block_delta.delta.text
    if (chunk.type === 'content_block_delta' && chunk.delta?.text) {
      chunk.delta.text = engine.deobfuscate(chunk.delta.text);
    }
  } else if (provider === 'gemini') {
    // Gemini streaming: candidates[].content.parts[].text
    if (chunk.candidates) {
      for (const candidate of chunk.candidates) {
        if (candidate.content?.parts) {
          for (const part of candidate.content.parts) {
            if (part.text) {
              part.text = engine.deobfuscate(part.text);
            }
          }
        }
      }
    }
  }

  return chunk;
}

/**
 * Forward a streaming response with de-obfuscation.
 * Returns the full collected response body for auditing.
 */
export async function forwardStreamingResponse(
  providerResponse: Response,
  engine: ObfuscationEngine,
  provider: 'openai' | 'anthropic' | 'gemini',
  write: (chunk: string) => void,
  close: () => void
): Promise<void> {
  try {
    for await (const chunk of processStreamingResponse(providerResponse, engine, provider)) {
      write(chunk);
    }
  } finally {
    close();
  }
}

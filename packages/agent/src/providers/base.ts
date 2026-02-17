/**
 * Base interface for AI provider adapters.
 * Each adapter knows how to extract text from a provider's request format,
 * transform requests/responses, and inject de-obfuscated text back.
 */

export interface ProviderAdapter {
  /** Provider name (e.g., 'openai', 'anthropic', 'gemini') */
  name: string;
  /** Base URL for the provider's API */
  baseUrl: string;

  /**
   * Extract all text content from the incoming request body.
   * Returns text segments that need to be obfuscated.
   */
  extractTextFromRequest(body: any): string[];

  /**
   * Build the outbound request to the real AI provider.
   * Takes the original request body and a map of original text -> obfuscated text.
   */
  buildObfuscatedRequest(body: any, textReplacements: Map<string, string>): any;

  /**
   * Extract all text content from the provider's response.
   * Returns text segments that need to be de-obfuscated.
   */
  extractTextFromResponse(body: any): string[];

  /**
   * Build the response to return to the caller.
   * Takes the provider's response and a map of token -> original text.
   */
  buildDeobfuscatedResponse(body: any, tokenMap: Map<string, string>): any;

  /**
   * Get the required headers for the outbound request.
   */
  getHeaders(apiKey: string): Record<string, string>;

  /**
   * Determine the full URL for a given request path.
   */
  getUrl(path: string): string;

  /**
   * Whether this provider supports streaming responses.
   */
  supportsStreaming: boolean;
}

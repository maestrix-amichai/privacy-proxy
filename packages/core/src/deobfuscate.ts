/**
 * De-obfuscation (hydration) — replaces tokens with original values in any text.
 * Works on plain text, JSON, HTML, Markdown, code, etc.
 */

/**
 * Replace all tokens in the text with their original values.
 * Processes longest tokens first to avoid partial matches.
 */
export function deobfuscate(text: string, tokenMap: Map<string, string>): string {
  if (!text || tokenMap.size === 0) return text;

  // Sort tokens by length (longest first) to avoid partial replacement issues
  const sortedEntries = [...tokenMap.entries()].sort(
    (a, b) => b[0].length - a[0].length
  );

  let result = text;
  for (const [token, original] of sortedEntries) {
    // Replace both with and without brackets for flexibility
    // Token format: [TYPE_NNN]
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'g');
    result = result.replace(regex, original);
  }

  return result;
}

/**
 * De-obfuscate a structured object by walking all string values.
 * Handles nested objects, arrays, and primitives.
 */
export function deobfuscateStructured(obj: unknown, tokenMap: Map<string, string>): unknown {
  if (typeof obj === 'string') {
    return deobfuscate(obj, tokenMap);
  }

  if (Array.isArray(obj)) {
    return obj.map((item) => deobfuscateStructured(item, tokenMap));
  }

  if (obj !== null && typeof obj === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj)) {
      result[key] = deobfuscateStructured(value, tokenMap);
    }
    return result;
  }

  // Primitives (number, boolean, null) pass through unchanged
  return obj;
}

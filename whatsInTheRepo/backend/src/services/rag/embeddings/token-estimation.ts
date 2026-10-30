import { Buffer } from "node:buffer";

/**
 * Budgets one token per UTF-8 byte; this is a conservative heuristic, not an
 * exact Gemini tokenizer or a guaranteed upper bound on token consumption.
 */
export function estimateTokenCount(text: string): number {
  if (typeof text !== "string") {
    throw new TypeError("Token estimation input must be a string.");
  }

  return Buffer.byteLength(text, "utf8");
}

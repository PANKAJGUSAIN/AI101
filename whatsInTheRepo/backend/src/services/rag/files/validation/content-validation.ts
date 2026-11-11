import type { ContentValidationResult } from "./types";

export function validateFileContent(
  bytes: Uint8Array,
  maxFileSizeBytes: number,
): ContentValidationResult {
  if (
    typeof maxFileSizeBytes !== "number" ||
    !Number.isSafeInteger(maxFileSizeBytes) ||
    maxFileSizeBytes < 0
  ) {
    throw new Error("maxFileSizeBytes must be a nonnegative safe integer (>= 0).");
  }

  if (bytes.byteLength > maxFileSizeBytes) {
    return { valid: false, reason: "file_size_limit" };
  }

  if (bytes.byteLength === 0) {
    return { valid: false, reason: "empty_content" };
  }

  if (bytes.includes(0x00)) {
    return { valid: false, reason: "binary_content" };
  }

  const decoder = new TextDecoder("utf-8", {
    fatal: true,
  });
  let content: string;

  try {
    content = decoder.decode(bytes);
  } catch {
    return { valid: false, reason: "invalid_encoding" };
  }

  if (content.trim().length === 0) {
    return { valid: false, reason: "empty_content" };
  }

  return { valid: true, content, sizeBytes: bytes.byteLength };
}

import { buildEmbeddingInput } from "./embedding-input";

import { GEMINI_RETRIEVAL_FORMAT } from "./constants";

import type { CodeChunk } from "../chunking";

export function formatDocumentEmbeddingInput(chunk: CodeChunk): string {
  return `${GEMINI_RETRIEVAL_FORMAT.documentTitle}: ${chunk.filePath}${GEMINI_RETRIEVAL_FORMAT.separator}${GEMINI_RETRIEVAL_FORMAT.documentContent}: ${buildEmbeddingInput(chunk)}`;
}

export function formatQueryEmbeddingInput(query: string): string {
  if (typeof query !== "string" || query.trim().length === 0) {
    throw new TypeError("Embedding query must be a non-empty string.");
  }

  return `${GEMINI_RETRIEVAL_FORMAT.queryTask}${GEMINI_RETRIEVAL_FORMAT.separator}${GEMINI_RETRIEVAL_FORMAT.queryContent}: ${query}`;
}

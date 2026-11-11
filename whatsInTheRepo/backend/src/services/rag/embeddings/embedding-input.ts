import type { CodeChunk } from "../chunking";

export function buildEmbeddingInput(chunk: CodeChunk): string {
  const lines = [`File: ${chunk.filePath}`, `Language: ${chunk.language}`];

  if (chunk.symbolName?.trim()) {
    lines.push(`Symbol: ${chunk.symbolName}`);
  }

  if (chunk.symbolType?.trim()) {
    lines.push(`Symbol type: ${chunk.symbolType}`);
  }

  lines.push("", "Source:");

  return `${lines.join("\n")}\n${chunk.content}`;
}

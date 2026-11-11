import { Buffer } from "node:buffer";

import { config } from "../config/env";
import {
  formatDocumentEmbeddingInput,
  formatQueryEmbeddingInput,
  generateEmbedding,
} from "../services/rag";

import type { CodeChunk } from "../services/rag";

const dimensions = 768;
const query = "How does the application validate authentication tokens?";

function chunk(
  filePath: string,
  symbolName: string,
  symbolType: string,
  content: string,
): CodeChunk {
  return {
    filePath,
    language: "typescript",
    content,
    chunkIndex: 0,
    startLine: 1,
    endLine: content.split("\n").length,
    sizeBytes: Buffer.byteLength(content, "utf8"),
    symbolName,
    symbolType,
  };
}

const authentication = chunk(
  "src/auth/token.ts",
  "validateToken",
  "function",
  [
    "function validateToken(token: string): boolean {",
    "  const [header, payload, signature] = token.split('.');",
    "  if (!header || !payload || !signature) return false;",
    "  return verifySignature(header, payload, signature) && !isExpired(payload);",
    "}",
  ].join("\n"),
);

const documents = [
  authentication,
  chunk(
    "src/cart/total.ts",
    "calculateCartTotal",
    "function",
    [
      "function calculateCartTotal(items: { price: number; quantity: number }[]): number {",
      "  return items.reduce((total, item) => total + item.price * item.quantity, 0);",
      "}",
    ].join("\n"),
  ),
  chunk(
    "src/utils/date.ts",
    "formatDate",
    "function",
    [
      "function formatDate(date: Date): string {",
      "  return date.toISOString().slice(0, 10);",
      "}",
    ].join("\n"),
  ),
];

interface Vector {
  values: number[];
  norm: number;
}

async function embed(
  label: string,
  text: string,
  requestNumber: number,
): Promise<Vector | undefined> {
  const result = await generateEmbedding(text);

  if (!result.ok) {
    console.error(`${label}: ${result.message} (${result.reason}, status ${result.statusCode}).`);
    console.error(`Stopped after ${requestNumber} of 4 requests; no further requests were made.`);
    process.exitCode = 1;

    return undefined;
  }

  const values = result.data.embedding;

  if (!Array.isArray(values) || values.length !== dimensions) {
    console.error(
      `${label}: expected exactly ${dimensions} embedding components; verification stopped.`,
    );
    process.exitCode = 1;

    return undefined;
  }

  for (const value of values) {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      console.error(
        `${label}: embedding contains a non-finite or non-numeric component; verification stopped.`,
      );
      process.exitCode = 1;

      return undefined;
    }
  }

  const norm = Math.hypot(...values);

  if (!Number.isFinite(norm) || norm === 0) {
    console.error(`${label}: embedding has an invalid L2 norm; verification stopped.`);
    process.exitCode = 1;

    return undefined;
  }

  return { values, norm };
}

function cosineSimilarity(query: Vector, document: Vector): number {
  return query.values.reduce(
    (sum, value, index) => sum + (value / query.norm) * (document.values[index] / document.norm),
    0,
  );
}

async function verifyEmbeddings(): Promise<void> {
  if (!config.geminiApiKey) {
    console.error(
      "Gemini embedding verification stopped: GEMINI_API_KEY is not configured. No requests were made.",
    );
    process.exitCode = 1;

    return;
  }

  const documentVectors: { filePath: string; vector: Vector }[] = [];

  for (const [index, document] of documents.entries()) {
    const vector = await embed(
      document.filePath,
      formatDocumentEmbeddingInput(document),
      index + 1,
    );

    if (!vector) {
      return;
    }

    documentVectors.push({ filePath: document.filePath, vector });
  }

  const queryVector = await embed("Query", formatQueryEmbeddingInput(query), 4);

  if (!queryVector) {
    return;
  }

  console.log(`Verified ${dimensions} finite numeric components in each of 4 vectors.`);
  console.log("L2 norms:");
  for (const { filePath, vector } of documentVectors) {
    console.log(`  ${filePath}: ${vector.norm.toFixed(12)}`);
  }

  console.log(`  Query: ${queryVector.norm.toFixed(12)}`);
  console.log(`Query: ${query}`);
  console.log("Cosine similarity ranking (highest first):");

  const ranked = documentVectors
    .map(({ filePath, vector }) => ({
      filePath,
      similarity: cosineSimilarity(queryVector, vector),
    }))
    .sort((left, right) => right.similarity - left.similarity);

  for (const [index, entry] of ranked.entries()) {
    console.log(`  ${index + 1}. ${entry.filePath}: ${entry.similarity.toFixed(12)}`);
  }

  console.log(
    `Authentication chunk ranked first: ${ranked[0].filePath === authentication.filePath ? "yes" : "no"}`,
  );
  console.log("Gemini requests: 4 (sequential).");
}

void verifyEmbeddings().catch(() => {
  console.error(
    "Gemini embedding verification failed unexpectedly; no further requests will be made.",
  );
  process.exitCode = 1;
});

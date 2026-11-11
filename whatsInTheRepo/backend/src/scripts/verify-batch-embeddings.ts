import { Buffer } from "node:buffer";
import { performance } from "node:perf_hooks";

import { config } from "../config/env";
import { formatDocumentEmbeddingInput, generateEmbedding } from "../services/rag";
import { isRecord } from "../utils/validation";

import type { CodeChunk } from "../services/rag";

const model = "gemini-embedding-2";
const dimensions = 768;
const timeoutMs = 30_000;
const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:batchEmbedContents`;
const providerStatuses = new Set([
  "INVALID_ARGUMENT",
  "FAILED_PRECONDITION",
  "OUT_OF_RANGE",
  "UNAUTHENTICATED",
  "PERMISSION_DENIED",
  "NOT_FOUND",
  "ALREADY_EXISTS",
  "ABORTED",
  "RESOURCE_EXHAUSTED",
  "CANCELLED",
  "DATA_LOSS",
  "UNKNOWN",
  "INTERNAL",
  "UNIMPLEMENTED",
  "UNAVAILABLE",
  "DEADLINE_EXCEEDED",
]);

function chunk(filePath: string, symbolName: string, content: string): CodeChunk {
  return {
    filePath,
    language: "typescript",
    content,
    chunkIndex: 0,
    startLine: 1,
    endLine: content.split("\n").length,
    sizeBytes: Buffer.byteLength(content, "utf8"),
    symbolName,
    symbolType: "function",
  };
}

const documents = [
  chunk(
    "src/auth/token.ts",
    "validateToken",
    [
      "function validateToken(token: string): boolean {",
      "  const [header, payload, signature] = token.split('.');",
      "  if (!header || !payload || !signature) return false;",
      "  return verifySignature(header, payload, signature) && !isExpired(payload);",
      "}",
    ].join("\n"),
  ),
  chunk(
    "src/cart/total.ts",
    "calculateCartTotal",
    [
      "function calculateCartTotal(items: { price: number; quantity: number }[]): number {",
      "  return items.reduce((total, item) => total + item.price * item.quantity, 0);",
      "}",
    ].join("\n"),
  ),
  chunk(
    "src/utils/date.ts",
    "formatDate",
    [
      "function formatDate(date: Date): string {",
      "  return date.toISOString().slice(0, 10);",
      "}",
    ].join("\n"),
  ),
];

async function providerStatus(response: Response): Promise<string | undefined> {
  try {
    const payload: unknown = await response.json();

    if (
      isRecord(payload) &&
      isRecord(payload.error) &&
      typeof payload.error.status === "string" &&
      providerStatuses.has(payload.error.status)
    ) {
      return payload.error.status;
    }
  } catch {
    return undefined;
  }

  return undefined;
}

function report(message: string): void {
  console.error(message);
  process.exitCode = 1;
}

function validateVector(
  value: unknown,
  label: string,
  printDimensions = false,
): number[] | undefined {
  if (!Array.isArray(value)) {
    report(`${label}: invalid response; expected a numeric values array.`);

    return undefined;
  }

  if (printDimensions) {
    console.log(`${label} dimensions: ${value.length}`);
  }

  if (value.length !== dimensions) {
    report(`${label}: expected exactly ${dimensions} dimensions; received ${value.length}.`);

    return undefined;
  }

  const vector: number[] = [];
  let nonzero = false;

  for (const component of value) {
    if (typeof component !== "number" || !Number.isFinite(component)) {
      report(`${label}: contains a non-numeric or non-finite component.`);

      return undefined;
    }

    if (component !== 0) {
      nonzero = true;
    }

    vector.push(component);
  }

  if (!nonzero) {
    report(`${label}: the vector is entirely zero.`);

    return undefined;
  }

  return vector;
}

function cosineSimilarity(left: number[], right: number[]): number {
  let leftScale = 0;
  let rightScale = 0;

  for (let index = 0; index < left.length; index++) {
    leftScale = Math.max(leftScale, Math.abs(left[index]));
    rightScale = Math.max(rightScale, Math.abs(right[index]));
  }

  let dot = 0;
  let leftSquares = 0;
  let rightSquares = 0;

  for (let index = 0; index < left.length; index++) {
    const leftValue = left[index] / leftScale;
    const rightValue = right[index] / rightScale;

    dot += leftValue * rightValue;
    leftSquares += leftValue * leftValue;
    rightSquares += rightValue * rightValue;
  }

  return dot / (Math.sqrt(leftSquares) * Math.sqrt(rightSquares));
}

async function verifyBatchEmbeddings(): Promise<void> {
  if (!config.geminiApiKey) {
    report(
      "Gemini batch embedding verification stopped: GEMINI_API_KEY is not configured. No HTTP request was made.",
    );

    return;
  }

  const formattedInputs = documents.map(formatDocumentEmbeddingInput);
  const requests = formattedInputs.map((text) => ({
    model: `models/${model}`,
    content: { parts: [{ text }] },
    embedContentConfig: { outputDimensionality: dimensions },
  }));
  const signal = AbortSignal.timeout(timeoutMs);
  const start = performance.now();
  let response: Response;

  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": config.geminiApiKey },
      body: JSON.stringify({ requests }),
      signal,
    });
  } catch {
    report(
      signal.aborted
        ? `Gemini batch embedding request timed out after ${timeoutMs} ms.`
        : "Gemini batch embedding network request failed.",
    );

    return;
  }

  console.log(`HTTP status: ${response.status}`);
  console.log(`Response time: ${(performance.now() - start).toFixed(2)} ms`);
  if (!response.ok) {
    const status = await providerStatus(response);

    report(
      `Gemini batch embedding request failed (HTTP ${response.status}${status ? `, ${status}` : ""}).`,
    );

    return;
  }

  let payload: unknown;

  try {
    payload = await response.json();
  } catch {
    report(
      signal.aborted
        ? "Gemini batch embedding response timed out."
        : "Gemini batch embedding returned malformed JSON.",
    );

    return;
  }

  if (!isRecord(payload) || !Array.isArray(payload.embeddings)) {
    report("Gemini batch embedding returned an invalid response: expected an embeddings array.");

    return;
  }

  const embeddings = payload.embeddings;

  console.log(`Vector count: ${embeddings.length}`);
  if (embeddings.length !== documents.length) {
    report(
      `Gemini batch embedding returned ${embeddings.length} vectors; expected exactly ${documents.length}.`,
    );

    return;
  }

  const batchVectors: number[][] = [];

  for (const [index, embedding] of embeddings.entries()) {
    if (!isRecord(embedding)) {
      report(`Vector ${index + 1}: invalid response; expected a numeric values array.`);

      return;
    }

    const vector = validateVector(embedding.values, `Vector ${index + 1}`, true);

    if (!vector) {
      return;
    }

    batchVectors.push(vector);
  }

  const individualVectors: number[][] = [];

  for (const [index, text] of formattedInputs.entries()) {
    const result = await generateEmbedding(text);

    if (!result.ok) {
      report(
        `Individual embedding ${index + 1} (${documents[index].filePath}) failed: ${result.reason} (status ${result.statusCode}).`,
      );

      return;
    }

    const vector = validateVector(result.data.embedding, `Individual vector ${index + 1}`);

    if (!vector) {
      return;
    }

    individualVectors.push(vector);
  }

  const similarities = batchVectors.map((batch) =>
    individualVectors.map((individual) => cosineSimilarity(batch, individual)),
  );
  const labels = documents.map((document) => document.filePath);
  const columnWidth = Math.max(
    "Batch \\ Individual".length,
    ...labels.map((label) => label.length),
  );

  console.log("Cosine similarity matrix (rows=batch, columns=individual):");
  console.log(
    [
      "Batch \\ Individual".padEnd(columnWidth),
      ...labels.map((label) => label.padStart(columnWidth)),
    ].join(" | "),
  );
  for (const [index, row] of similarities.entries()) {
    console.log(
      [
        labels[index].padEnd(columnWidth),
        ...row.map((score) => score.toFixed(12).padStart(columnWidth)),
      ].join(" | "),
    );
  }

  let mappingsValid = true;

  for (const [index, row] of similarities.entries()) {
    const highest = Math.max(...row);
    const matches = row.flatMap((score, candidate) => (score === highest ? [candidate] : []));

    if (matches.length !== 1) {
      report(
        `Batch vector ${index + 1} (${labels[index]}): ambiguous highest similarity (${matches.length} matches).`,
      );
      mappingsValid = false;
    } else if (matches[0] !== index) {
      report(
        `Batch vector ${index + 1} (${labels[index]}): highest similarity matched ${labels[matches[0]]} instead.`,
      );
      mappingsValid = false;
    } else {
      console.log(
        `Batch vector ${index + 1} uniquely matches individual vector ${index + 1}: ${labels[index]}`,
      );
    }
  }

  if (!mappingsValid) {
    return;
  }

  console.log(
    "Ordering verification passed: each batch vector uniquely matches its corresponding individual vector.",
  );
  console.log("Gemini synchronous batch embedding verification passed.");
}

void verifyBatchEmbeddings().catch(() => {
  report("Gemini batch embedding verification failed unexpectedly.");
});

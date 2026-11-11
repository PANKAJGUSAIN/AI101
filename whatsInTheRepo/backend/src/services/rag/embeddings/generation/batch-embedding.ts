import { isRecord } from "../../../../utils/validation";
import { defaultEmbeddingDependencies, failure, isEmbeddingVector } from "./embedding";
import { providerFailure } from "./provider-metadata";
import { estimateTokenCount } from "../token-estimation";

import { DEFAULT_EMBEDDING_BATCH_CONFIG } from "../batch-planning/constants";
import { GEMINI_EMBEDDING } from "./constants";

import type { EmbeddingBatch, EmbeddingBatchConfig } from "../types";
import type {
  BatchEmbeddingDependencies,
  BatchEmbeddingResult,
  EmbeddingFailure,
  IndexedEmbedding,
} from "./types";

/**
 * Positional mapping is supported by our empirical smoke test; a formal provider
 * ordering guarantee remains unverified.
 */
export function createBatchEmbeddingService(overrides: Partial<BatchEmbeddingDependencies> = {}) {
  const dependencies = {
    ...defaultEmbeddingDependencies,
    batchConfig: DEFAULT_EMBEDDING_BATCH_CONFIG,
    ...overrides,
  };

  return async function generateBatchEmbeddings(
    batch: EmbeddingBatch,
  ): Promise<BatchEmbeddingResult> {
    const validation = validateEmbeddingBatch(batch, dependencies.batchConfig);

    if (!validation.ok) {
      return validation;
    }

    const inputs = validation.data.inputs;

    const apiKey = dependencies.getApiKey();

    if (typeof apiKey !== "string" || apiKey.trim().length === 0) {
      return failure("configuration_error", 500);
    }

    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<BatchEmbeddingResult>((resolve) => {
      timer = setTimeout(() => {
        controller.abort();
        resolve(failure("timeout", 504));
      }, dependencies.timeoutMs);
    });

    try {
      const result = await Promise.race([request(apiKey), timeout]);

      if (
        !result.ok &&
        (result.reason === "timeout" ||
          result.reason === "network_error" ||
          result.reason === "provider_failure" ||
          result.reason === "invalid_response")
      ) {
        dependencies.logError(result.message, {
          reason: result.reason,
          statusCode: result.statusCode,
        });
      }

      return result;
    } finally {
      clearTimeout(timer);
    }

    async function request(apiKey: string): Promise<BatchEmbeddingResult> {
      let response: Response;

      try {
        response = await dependencies.fetch(GEMINI_EMBEDDING.batchEndpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify({
            requests: inputs.map(({ text }) => ({
              model: `models/${GEMINI_EMBEDDING.model}`,
              content: { parts: [{ text }] },
              embedContentConfig: { outputDimensionality: GEMINI_EMBEDDING.dimensions },
            })),
          }),
          signal: controller.signal,
        });
      } catch {
        return failure(
          controller.signal.aborted ? "timeout" : "network_error",
          controller.signal.aborted ? 504 : 502,
        );
      }

      if (controller.signal.aborted) {
        return failure("timeout", 504);
      }

      if (response.status === 401 || response.status === 403) {
        return providerFailure(response, failure("authentication_failed", response.status));
      }

      if (response.status === 429) {
        return providerFailure(response, failure("rate_limited", 429));
      }

      if (!response.ok) {
        return providerFailure(response, failure("provider_failure", 502));
      }

      let payload: unknown;

      try {
        payload = await response.json();
      } catch {
        return failure(
          controller.signal.aborted ? "timeout" : "invalid_response",
          controller.signal.aborted ? 504 : 502,
        );
      }

      if (controller.signal.aborted) {
        return failure("timeout", 504);
      }

      if (
        !isRecord(payload) ||
        !Array.isArray(payload.embeddings) ||
        payload.embeddings.length !== inputs.length
      ) {
        return failure("invalid_response", 502);
      }

      const embeddings: IndexedEmbedding[] = [];

      for (const [position, entry] of payload.embeddings.entries()) {
        if (!isRecord(entry) || !isEmbeddingVector(entry.values)) {
          return failure("invalid_response", 502);
        }

        embeddings.push({ inputIndex: inputs[position].inputIndex, embedding: entry.values });
      }

      return { ok: true, data: { embeddings } };
    }
  };
}

export const generateBatchEmbeddings = createBatchEmbeddingService();

/** Internal shared validation returns a detached snapshot for asynchronous callers. */
export function validateEmbeddingBatch(
  batch: EmbeddingBatch,
  config: Partial<EmbeddingBatchConfig> = DEFAULT_EMBEDDING_BATCH_CONFIG,
): { ok: true; data: EmbeddingBatch } | EmbeddingFailure {
  if (!validBatchShape(batch)) {
    return failure("invalid_input", 400);
  }

  const rawBudget: unknown = config;

  if (!isRecord(rawBudget)) {
    return failure("configuration_error", 500);
  }

  const budget: EmbeddingBatchConfig = { ...DEFAULT_EMBEDDING_BATCH_CONFIG, ...config };

  for (const field of ["maxTokensPerInput", "maxTokensPerBatch", "maxInputsPerBatch"] as const) {
    if (
      typeof budget[field] !== "number" ||
      !Number.isSafeInteger(budget[field]) ||
      budget[field] <= 0
    ) {
      return failure("configuration_error", 500);
    }
  }

  if (batch.inputs.length > budget.maxInputsPerBatch || !validBatchInputs(batch, budget)) {
    return failure("invalid_input", 400);
  }

  return {
    ok: true,
    data: {
      inputs: batch.inputs.map(({ inputIndex, text, estimatedTokens }) => ({
        inputIndex,
        text,
        estimatedTokens,
      })),
      totalEstimatedTokens: batch.totalEstimatedTokens,
    },
  };
}

function validBatchShape(batch: EmbeddingBatch): boolean {
  return (
    isRecord(batch) &&
    Array.isArray(batch.inputs) &&
    batch.inputs.length > 0 &&
    typeof batch.totalEstimatedTokens === "number" &&
    Number.isSafeInteger(batch.totalEstimatedTokens) &&
    batch.totalEstimatedTokens > 0
  );
}

function validBatchInputs(batch: EmbeddingBatch, budget: EmbeddingBatchConfig): boolean {
  const indexes = new Set<number>();
  let total = 0;

  for (const input of batch.inputs) {
    if (
      !isRecord(input) ||
      typeof input.inputIndex !== "number" ||
      !Number.isSafeInteger(input.inputIndex) ||
      input.inputIndex < 0 ||
      indexes.has(input.inputIndex) ||
      typeof input.text !== "string" ||
      input.text.trim().length === 0 ||
      typeof input.estimatedTokens !== "number" ||
      !Number.isSafeInteger(input.estimatedTokens) ||
      input.estimatedTokens <= 0
    ) {
      return false;
    }

    const estimatedTokens = estimateTokenCount(input.text);

    if (
      input.estimatedTokens !== estimatedTokens ||
      estimatedTokens > budget.maxTokensPerInput ||
      estimatedTokens > budget.maxTokensPerBatch - total ||
      estimatedTokens > Number.MAX_SAFE_INTEGER - total
    ) {
      return false;
    }

    indexes.add(input.inputIndex);
    total += estimatedTokens;
  }

  return total === batch.totalEstimatedTokens;
}

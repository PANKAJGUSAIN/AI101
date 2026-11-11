import { config } from "../../../../config/env";
import { isRecord } from "../../../../utils/validation";
import { providerFailure } from "./provider-metadata";

import { embeddingMessages, GEMINI_EMBEDDING } from "./constants";

import type {
  EmbeddingDependencies,
  EmbeddingErrorStatus,
  EmbeddingFailure,
  EmbeddingFailureReason,
  EmbeddingResult,
} from "./types";

export const defaultEmbeddingDependencies: EmbeddingDependencies = {
  fetch: (...args) => fetch(...args),
  getApiKey: () => config.geminiApiKey,
  timeoutMs: GEMINI_EMBEDDING.timeoutMs,
  logError: (message, context) => console.error(message, context),
};

export function createEmbeddingService(overrides: Partial<EmbeddingDependencies> = {}) {
  const dependencies = { ...defaultEmbeddingDependencies, ...overrides };

  return async function generateEmbedding(text: string): Promise<EmbeddingResult> {
    if (typeof text !== "string" || text.trim().length === 0) {
      return failure("invalid_input", 400);
    }

    const apiKey = dependencies.getApiKey();

    if (typeof apiKey !== "string" || apiKey.trim().length === 0) {
      return failure("configuration_error", 500);
    }

    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<EmbeddingResult>((resolve) => {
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

    async function request(apiKey: string): Promise<EmbeddingResult> {
      let response: Response;

      try {
        response = await dependencies.fetch(GEMINI_EMBEDDING.endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify({
            model: `models/${GEMINI_EMBEDDING.model}`,
            content: { parts: [{ text }] },
            outputDimensionality: GEMINI_EMBEDDING.dimensions,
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
        !isRecord(payload.embedding) ||
        !isEmbeddingVector(payload.embedding.values)
      ) {
        return failure("invalid_response", 502);
      }

      return { ok: true, data: { embedding: payload.embedding.values } };
    }
  };
}

export const generateEmbedding = createEmbeddingService();

export function failure(
  reason: EmbeddingFailureReason,
  statusCode: EmbeddingErrorStatus,
): EmbeddingFailure {
  return { ok: false, reason, statusCode, message: embeddingMessages[reason] };
}

export function isEmbeddingVector(value: unknown): value is number[] {
  if (!Array.isArray(value) || value.length !== GEMINI_EMBEDDING.dimensions) {
    return false;
  }

  let nonzero = false;

  for (const entry of value) {
    if (typeof entry !== "number" || !Number.isFinite(entry)) {
      return false;
    }

    if (entry !== 0) {
      nonzero = true;
    }
  }

  return nonzero;
}

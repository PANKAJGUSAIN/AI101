import { isRecord } from "../../../utils/validation";

import { DEFAULT_EMBEDDING_RETRY_CONFIG } from "./constants";

import type { EmbeddingFailure } from "../embeddings";
import type {
  EmbeddingRetryConfig,
  EmbeddingRetryDecision,
  EmbeddingRetryFailure,
  EmbeddingRetryPolicy,
  EmbeddingRetryPolicyOptions,
} from "./types";

const retryableStatuses = new Set([500, 502, 503, 504]);

export function createEmbeddingRetryPolicy(
  options: EmbeddingRetryPolicyOptions = {},
): EmbeddingRetryPolicy {
  const rawOptions: unknown = options;

  if (!isRecord(rawOptions)) {
    throw new TypeError("Embedding retry policy options must be an object.");
  }

  if (Object.keys(rawOptions).some((field) => field !== "config" && field !== "random")) {
    throw new TypeError("Embedding retry policy options only support config and random.");
  }

  const rawConfig: unknown = options.config;

  if (rawConfig !== undefined && !isRecord(rawConfig)) {
    throw new TypeError("Embedding retry config must be an object.");
  }

  if (
    rawConfig &&
    Object.keys(rawConfig).some(
      (field) => field !== "maxRetries" && field !== "baseDelayMs" && field !== "maxDelayMs",
    )
  ) {
    throw new TypeError(
      "Embedding retry config only supports maxRetries, baseDelayMs and maxDelayMs.",
    );
  }

  const config: EmbeddingRetryConfig = { ...DEFAULT_EMBEDDING_RETRY_CONFIG, ...options.config };

  validateInteger(config.maxRetries, "maxRetries", 0);
  validateInteger(config.baseDelayMs, "baseDelayMs", 1);
  validateInteger(config.maxDelayMs, "maxDelayMs", 1);
  if (config.maxDelayMs < config.baseDelayMs) {
    throw new TypeError("maxDelayMs must be greater than or equal to baseDelayMs.");
  }

  const random = options.random === undefined ? Math.random : options.random;

  if (typeof random !== "function") {
    throw new TypeError("Embedding retry random must be a function.");
  }

  function decide(failure: EmbeddingRetryFailure, retriesUsed: number): EmbeddingRetryDecision {
    validateInteger(retriesUsed, "retriesUsed", 0);
    if (!isRecord(failure) || failure.ok !== false) {
      throw new TypeError("Embedding retry failure must be an unsuccessful result.");
    }

    if (failure.reason === "temporarily_unavailable") {
      return { action: "defer", retryAfterMs: failure.retryAfterMs, failure };
    }

    if (failure.reason === "permanently_exceeds_capacity") {
      return { action: "stop", reason: "permanent_capacity", failure };
    }

    const providerFailure: EmbeddingFailure = failure;

    if (!isRetryable(providerFailure)) {
      return { action: "stop", reason: "non_retryable", failure: providerFailure };
    }

    if (retriesUsed >= config.maxRetries) {
      return { action: "stop", reason: "exhausted", failure: providerFailure };
    }

    const backoff = cappedBackoff(config, retriesUsed);
    const sample = random();

    if (typeof sample !== "number" || !Number.isFinite(sample) || sample < 0 || sample >= 1) {
      throw new TypeError("Embedding retry random must return a finite number in [0, 1).");
    }

    const jitteredDelay = Math.floor(sample * backoff);
    const retryAfter = providerFailure.retryAfterMs;

    if (
      retryAfter !== undefined &&
      (typeof retryAfter !== "number" || !Number.isSafeInteger(retryAfter) || retryAfter < 0)
    ) {
      throw new TypeError(
        "Embedding retry failure retryAfterMs must be a nonnegative safe integer.",
      );
    }

    return { action: "retry", delayMs: Math.max(jitteredDelay, retryAfter ?? 0), failure };
  }

  return { decide };
}

function validateInteger(value: unknown, name: string, minimum: number): asserts value is number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < minimum) {
    throw new TypeError(
      `${name} must be a ${minimum === 0 ? "nonnegative" : "positive"} safe integer.`,
    );
  }
}

function isRetryable(failure: EmbeddingFailure): boolean {
  return (
    failure.reason === "rate_limited" ||
    failure.reason === "network_error" ||
    failure.reason === "timeout" ||
    (failure.reason === "provider_failure" &&
      typeof failure.providerStatusCode === "number" &&
      retryableStatuses.has(failure.providerStatusCode))
  );
}

function cappedBackoff(config: EmbeddingRetryConfig, retriesUsed: number): number {
  let backoff = config.baseDelayMs;

  for (let index = 0; index < retriesUsed && backoff < config.maxDelayMs; index++) {
    if (backoff >= config.maxDelayMs / 2) {
      return config.maxDelayMs;
    }

    backoff *= 2;
  }

  return backoff;
}

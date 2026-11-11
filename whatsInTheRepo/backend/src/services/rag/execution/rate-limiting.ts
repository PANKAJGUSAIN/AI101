import { performance } from "node:perf_hooks";

import { isRecord } from "../../../utils/validation";

import {
  DEFAULT_EMBEDDING_RATE_LIMIT_CONFIG,
  EMBEDDING_RATE_LIMIT_DAY_WINDOW_MS,
} from "./constants";

import type {
  EmbeddingRateLimitConfig,
  EmbeddingRateLimitConstraint,
  EmbeddingRateLimiter,
  EmbeddingRateLimiterOptions,
  EmbeddingRateLimitRequest,
  EmbeddingRateLimitResult,
  EmbeddingRequestCategory,
} from "./types";

interface TimedReservation {
  timestamp: number;
  requestCount: number;
}

interface MinuteReservation extends TimedReservation {
  estimatedTokens: number;
  category: EmbeddingRequestCategory;
}

const defaultClock = () => Math.floor(performance.now());

export function createEmbeddingRateLimiter(
  options: EmbeddingRateLimiterOptions = {},
): EmbeddingRateLimiter {
  const rawOptions: unknown = options;

  if (!isRecord(rawOptions)) {
    throw new TypeError("Embedding rate limiter options must be an object.");
  }

  if (Object.keys(rawOptions).some((field) => field !== "config" && field !== "clock")) {
    throw new TypeError("Embedding rate limiter options only support config and clock.");
  }

  const rawConfig: unknown = options.config;

  if (rawConfig !== undefined && !isRecord(rawConfig)) {
    throw new TypeError("Embedding rate limit config must be an object.");
  }

  const config: EmbeddingRateLimitConfig = {
    ...DEFAULT_EMBEDDING_RATE_LIMIT_CONFIG,
    ...options.config,
  };
  const dayWindowMs =
    config.dayWindowMs === undefined ? EMBEDDING_RATE_LIMIT_DAY_WINDOW_MS : config.dayWindowMs;
  const clock = options.clock === undefined ? defaultClock : options.clock;

  if (typeof clock !== "function") {
    throw new TypeError("Embedding rate limiter clock must be a function.");
  }

  for (const field of [
    "maxRequestsPerMinute",
    "maxTokensPerMinute",
    "maxRequestsPerDay",
    "minuteWindowMs",
  ] as const) {
    validateInteger(config[field], `Embedding rate limit config ${field}`, 1);
  }

  validateInteger(
    config.reservedQueryTokensPerMinute,
    "Embedding rate limit config reservedQueryTokensPerMinute",
    0,
  );
  if (config.reservedQueryTokensPerMinute > config.maxTokensPerMinute) {
    throw new TypeError(
      "Embedding rate limit reservedQueryTokensPerMinute cannot exceed maxTokensPerMinute.",
    );
  }

  validateInteger(dayWindowMs, "Embedding rate limit config dayWindowMs", 1);

  const indexingTokenLimit = config.maxTokensPerMinute - config.reservedQueryTokensPerMinute;
  let minute: MinuteReservation[] = [];
  let day: TimedReservation[] = [];
  let lastNow: number | undefined;

  function tryReserve(request: EmbeddingRateLimitRequest): EmbeddingRateLimitResult {
    if (!isRecord(request)) {
      throw new TypeError("Embedding rate limit request must be an object.");
    }

    const { requestCount, estimatedTokens: tokens, category: requestCategory } = request;

    validateInteger(requestCount, "Embedding rate limit requestCount", 1);
    validateInteger(tokens, "Embedding rate limit estimatedTokens", 1);
    if (requestCategory !== "indexing" && requestCategory !== "query") {
      throw new TypeError('Embedding rate limit category must be "indexing" or "query".');
    }

    const timestamp = clock();

    validateInteger(timestamp, "Embedding rate limiter clock timestamp", 0);
    if (lastNow !== undefined && timestamp < lastNow) {
      throw new TypeError("Embedding rate limiter clock must not move backwards.");
    }

    lastNow = timestamp;

    minute = minute.filter((entry) => timestamp - entry.timestamp < config.minuteWindowMs);
    day = day.filter((entry) => timestamp - entry.timestamp < dayWindowMs);

    if (requestCount > config.maxRequestsPerMinute) {
      return permanent("requests_per_minute", requestCount, config.maxRequestsPerMinute);
    }

    if (requestCount > config.maxRequestsPerDay) {
      return permanent("requests_per_day", requestCount, config.maxRequestsPerDay);
    }

    if (tokens > config.maxTokensPerMinute) {
      return permanent("tokens_per_minute", tokens, config.maxTokensPerMinute);
    }

    if (requestCategory === "indexing" && tokens > indexingTokenLimit) {
      return permanent("indexing_tokens_per_minute", tokens, indexingTokenLimit);
    }

    let minuteRequests = 0;
    let minuteTokens = 0;
    let indexingTokens = 0;
    let dayRequests = 0;

    for (const entry of minute) {
      minuteRequests += entry.requestCount;
      minuteTokens += entry.estimatedTokens;
      if (entry.category === "indexing") {
        indexingTokens += entry.estimatedTokens;
      }
    }

    for (const entry of day) {
      dayRequests += entry.requestCount;
    }

    const retryAfterMs = Math.max(
      releaseAfter(
        minute,
        timestamp,
        config.minuteWindowMs,
        config.maxRequestsPerMinute,
        minuteRequests,
        requestCount,
        (entry) => entry.requestCount,
      ),
      releaseAfter(
        minute,
        timestamp,
        config.minuteWindowMs,
        config.maxTokensPerMinute,
        minuteTokens,
        tokens,
        (entry) => entry.estimatedTokens,
      ),
      releaseAfter(
        day,
        timestamp,
        dayWindowMs,
        config.maxRequestsPerDay,
        dayRequests,
        requestCount,
        (entry) => entry.requestCount,
      ),
      requestCategory === "indexing"
        ? releaseAfter(
            minute,
            timestamp,
            config.minuteWindowMs,
            indexingTokenLimit,
            indexingTokens,
            tokens,
            (entry) => (entry.category === "indexing" ? entry.estimatedTokens : 0),
          )
        : 0,
    );

    if (retryAfterMs > 0) {
      return { ok: false, reason: "temporarily_unavailable", retryAfterMs };
    }

    minute.push({ timestamp, requestCount, estimatedTokens: tokens, category: requestCategory });
    day.push({ timestamp, requestCount });

    return { ok: true };
  }

  return { tryReserve };
}

function validateInteger(value: unknown, name: string, minimum: number): asserts value is number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < minimum) {
    throw new TypeError(
      `${name} must be a ${minimum === 0 ? "nonnegative" : "positive"} safe integer.`,
    );
  }
}

function permanent(
  constraint: EmbeddingRateLimitConstraint,
  requested: number,
  limit: number,
): EmbeddingRateLimitResult {
  return { ok: false, reason: "permanently_exceeds_capacity", constraint, requested, limit };
}

function releaseAfter<T extends TimedReservation>(
  reservations: readonly T[],
  now: number,
  windowMs: number,
  limit: number,
  used: number,
  requested: number,
  weight: (entry: T) => number,
): number {
  if (requested <= limit - used) {
    return 0;
  }

  const needed = requested - (limit - used);
  let released = 0;

  for (const entry of reservations) {
    released += weight(entry);
    if (released >= needed) {
      return windowMs - (now - entry.timestamp);
    }
  }

  throw new Error("Embedding rate limit capacity invariant violated.");
}

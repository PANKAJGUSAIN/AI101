import type { EmbeddingRetryConfig } from "./types";

/** Conservative application budgets, not verified Gemini quota limits. */
export const DEFAULT_EMBEDDING_RATE_LIMIT_CONFIG = {
  maxRequestsPerMinute: 80,
  maxTokensPerMinute: 24_000,
  maxRequestsPerDay: 800,
  reservedQueryTokensPerMinute: 4_000,
  minuteWindowMs: 60_000,
} as const;

/** Application-level rolling window; it may differ from Gemini's daily quota reset schedule. */
export const EMBEDDING_RATE_LIMIT_DAY_WINDOW_MS = 24 * 60 * 60 * 1000;

export const DEFAULT_EMBEDDING_RETRY_CONFIG: Readonly<EmbeddingRetryConfig> = {
  maxRetries: 3,
  baseDelayMs: 1000,
  maxDelayMs: 30000,
};

import type { EmbeddingFailureReason } from "./types";

export const GEMINI_EMBEDDING = {
  model: "gemini-embedding-2",
  dimensions: 768,
  endpoint:
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2:embedContent",
  batchEndpoint:
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2:batchEmbedContents",
  timeoutMs: 30_000,
} as const;

export const embeddingMessages = {
  configuration_error: "Gemini embedding is not configured.",
  invalid_input: "Embedding input must be a non-empty string.",
  authentication_failed: "Gemini embedding authentication failed.",
  rate_limited: "Gemini embedding rate limit exceeded. Please try again later.",
  timeout: "Gemini embedding request timed out. Please try again later.",
  provider_failure: "Gemini embedding request failed. Please try again later.",
  network_error: "Unable to reach the Gemini embedding API. Please try again later.",
  invalid_response: "Gemini embedding API returned an invalid response.",
} as const satisfies Record<EmbeddingFailureReason, string>;

import type { EmbeddingBatchConfig } from "../batch-planning/types";

export interface EmbeddingData {
  embedding: number[];
}

export type EmbeddingFailureReason =
  | "configuration_error"
  | "invalid_input"
  | "authentication_failed"
  | "rate_limited"
  | "timeout"
  | "provider_failure"
  | "network_error"
  | "invalid_response";

export type EmbeddingErrorStatus = 400 | 401 | 403 | 429 | 500 | 502 | 504;

export interface EmbeddingFailure {
  ok: false;
  reason: EmbeddingFailureReason;
  statusCode: EmbeddingErrorStatus;
  message: string;
  providerStatusCode?: number;
  retryAfterMs?: number;
}

export type EmbeddingResult =
  | { ok: true; data: EmbeddingData }
  | EmbeddingFailure;

export interface EmbeddingDependencies {
  fetch: typeof fetch;
  getApiKey: () => string | undefined;
  timeoutMs: number;
  logError: (message: string, context: { reason: EmbeddingFailureReason; statusCode: EmbeddingErrorStatus }) => void;
}

export interface IndexedEmbedding {
  inputIndex: number;
  embedding: number[];
}

export interface BatchEmbeddingData {
  embeddings: IndexedEmbedding[];
}

export type BatchEmbeddingResult =
  | { ok: true; data: BatchEmbeddingData }
  | EmbeddingFailure;

export interface BatchEmbeddingDependencies extends EmbeddingDependencies {
  batchConfig: Partial<EmbeddingBatchConfig>;
}

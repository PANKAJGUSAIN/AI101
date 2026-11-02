import type { CodeChunk } from "../chunking/types";
import type { PrioritizedRepositoryFile } from "../files/types";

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

export interface EmbeddingBatchConfig {
  maxTokensPerInput: number;
  maxTokensPerBatch: number;
  maxInputsPerBatch: number;
}

export interface PlannedEmbeddingInput {
  inputIndex: number;
  text: string;
  estimatedTokens: number;
}

export interface EmbeddingBatch {
  inputs: PlannedEmbeddingInput[];
  totalEstimatedTokens: number;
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

export type EmbeddingInputRejectionReason =
  | "invalid_input"
  | "input_token_limit"
  | "batch_token_limit";

export interface RejectedEmbeddingInput {
  inputIndex: number;
  reason: EmbeddingInputRejectionReason;
  estimatedTokens?: number;
}

export interface EmbeddingBatchPlan {
  batches: EmbeddingBatch[];
  rejectedInputs: RejectedEmbeddingInput[];
}

export interface EmbeddingInputSource {
  file: PrioritizedRepositoryFile;
  chunk: CodeChunk;
}

export interface RejectedEmbeddingSource extends RejectedEmbeddingInput, EmbeddingInputSource {}

export interface EmbeddingPreparationResult {
  batches: EmbeddingBatch[];
  inputToChunk: Map<number, EmbeddingInputSource>;
  rejectedInputs: RejectedEmbeddingSource[];
}

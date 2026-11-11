import type {
  BatchEmbeddingData,
  BatchEmbeddingResult,
  EmbeddingBatch,
  EmbeddingBatchConfig,
  EmbeddingData,
  EmbeddingFailure,
  EmbeddingResult,
} from "../embeddings";
import type {
  EmbeddingInputSource,
  EmbeddingPreparationResult,
  RejectedEmbeddingSource,
} from "../embeddings/preparation/types";

export type EmbeddingRequestCategory = "indexing" | "query";

export interface EmbeddingRateLimitConfig {
  maxRequestsPerMinute: number;
  maxTokensPerMinute: number;
  maxRequestsPerDay: number;
  reservedQueryTokensPerMinute: number;
  minuteWindowMs: number;
  /** Optional override for the conservative rolling 24-hour application policy. */
  dayWindowMs?: number;
}

export interface EmbeddingRateLimiterOptions {
  config?: Partial<EmbeddingRateLimitConfig>;
  clock?: () => number;
}

export interface EmbeddingRateLimitRequest {
  /** Quota request units supplied by the caller, not inferred from HTTP batches. */
  requestCount: number;
  estimatedTokens: number;
  category: EmbeddingRequestCategory;
}

export type EmbeddingRateLimitConstraint =
  "requests_per_minute" | "requests_per_day" | "tokens_per_minute" | "indexing_tokens_per_minute";

export type EmbeddingRateLimitResult =
  | { ok: true }
  | { ok: false; reason: "temporarily_unavailable"; retryAfterMs: number }
  | {
      ok: false;
      reason: "permanently_exceeds_capacity";
      constraint: EmbeddingRateLimitConstraint;
      requested: number;
      limit: number;
    };

export interface EmbeddingRateLimiter {
  tryReserve(request: EmbeddingRateLimitRequest): EmbeddingRateLimitResult;
}

export interface EmbeddingExecutionDependencies {
  rateLimiter: EmbeddingRateLimiter;
  generateBatchEmbeddings: (batch: EmbeddingBatch) => Promise<BatchEmbeddingResult>;
  generateEmbedding: (text: string) => Promise<EmbeddingResult>;
  batchConfig: Partial<EmbeddingBatchConfig>;
}

export type EmbeddingExecutionDeferral = Extract<
  EmbeddingRateLimitResult,
  { reason: "temporarily_unavailable" }
>;
export type EmbeddingExecutionRejection = Extract<
  EmbeddingRateLimitResult,
  { reason: "permanently_exceeds_capacity" }
>;

export type EmbeddingExecutionResult<T> =
  | { ok: true; data: T }
  | EmbeddingFailure
  | EmbeddingExecutionDeferral
  | EmbeddingExecutionRejection;

export type BatchEmbeddingExecutionResult = EmbeddingExecutionResult<BatchEmbeddingData>;
export type QueryEmbeddingExecutionResult = EmbeddingExecutionResult<EmbeddingData>;

export interface EmbeddingExecutionService {
  executeBatchEmbedding(batch: EmbeddingBatch): Promise<BatchEmbeddingExecutionResult>;
  executeQueryEmbedding(text: string): Promise<QueryEmbeddingExecutionResult>;
}

export interface EmbeddingRetryConfig {
  maxRetries: number;
  baseDelayMs: number;
  maxDelayMs: number;
}

export interface EmbeddingRetryPolicyOptions {
  config?: Partial<EmbeddingRetryConfig>;
  random?: () => number;
}

export type EmbeddingRetryFailure =
  EmbeddingFailure | EmbeddingExecutionDeferral | EmbeddingExecutionRejection;

export type EmbeddingRetryDecision =
  | { action: "retry"; delayMs: number; failure: EmbeddingRetryFailure }
  | { action: "defer"; retryAfterMs: number; failure: EmbeddingExecutionDeferral }
  | { action: "stop"; reason: "non_retryable"; failure: EmbeddingFailure }
  | { action: "stop"; reason: "exhausted"; failure: EmbeddingFailure }
  | { action: "stop"; reason: "permanent_capacity"; failure: EmbeddingExecutionRejection };

export interface EmbeddingRetryPolicy {
  decide(failure: EmbeddingRetryFailure, retriesUsed: number): EmbeddingRetryDecision;
}

export type EmbeddingSchedulerStatus = "pending" | "running" | "deferred" | "completed" | "failed";
export type EmbeddingSchedulerStopReason =
  "non_retryable" | "exhausted" | "permanent_capacity" | "unexpected_error" | "scheduling_overflow";

export interface ScheduledEmbeddingBatch {
  batchId: string;
  batch: EmbeddingBatch;
  status: EmbeddingSchedulerStatus;
  retriesUsed: number;
  nextAttemptAt?: number;
  result?: BatchEmbeddingExecutionResult;
  failure?: EmbeddingRetryFailure;
  stopReason?: EmbeddingSchedulerStopReason;
}

export type EmbeddingSchedulerListener = (batch: ScheduledEmbeddingBatch) => void;

export interface EmbeddingSchedulerOptions {
  executionService?: Pick<EmbeddingExecutionService, "executeBatchEmbedding">;
  retryPolicy?: EmbeddingRetryPolicy;
  clock?: () => number;
  setTimer?: (callback: () => void, delayMs: number) => unknown;
  clearTimer?: (timer: unknown) => void;
}

export interface EmbeddingScheduler {
  enqueue(batchId: string, batch: EmbeddingBatch): ScheduledEmbeddingBatch;
  getBatch(batchId: string): ScheduledEmbeddingBatch | undefined;
  getBatches(): ScheduledEmbeddingBatch[];
  subscribe(listener: EmbeddingSchedulerListener): () => void;
  start(): void;
  stop(): void;
}

export interface EmbeddingOrchestrationDependencies {
  scheduler?: Pick<EmbeddingScheduler, "enqueue" | "subscribe" | "start">;
  createScheduler?: () => Pick<EmbeddingScheduler, "enqueue" | "subscribe" | "start">;
  createOperationId?: () => string;
}

export interface RepositoryChunkEmbedding extends EmbeddingInputSource {
  inputIndex: number;
  embedding: number[];
}

export interface FailedRepositoryChunk extends EmbeddingInputSource {
  inputIndex: number;
  failure: EmbeddingRetryFailure;
  stopReason?: EmbeddingSchedulerStopReason;
}

export interface RepositoryEmbeddingResult {
  indexingOperationId: string;
  embeddings: RepositoryChunkEmbedding[];
  failedChunks: FailedRepositoryChunk[];
  rejectedInputs: RejectedEmbeddingSource[];
}

export interface EmbeddingOrchestrationService {
  executeRepositoryEmbeddings(
    preparation: EmbeddingPreparationResult,
  ): Promise<RepositoryEmbeddingResult>;
}

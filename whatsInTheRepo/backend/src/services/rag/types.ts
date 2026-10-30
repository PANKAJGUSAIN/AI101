import type { RepositoryTreeEntry } from "../github";

export type FileExclusionReason =
  | "not_a_file"
  | "excluded_directory"
  | "excluded_filename"
  | "excluded_pattern"
  | "unsupported_extension";

export interface ExcludedRepositoryFile {
  entry: RepositoryTreeEntry;
  reason: FileExclusionReason;
}

export interface FileFilteringResult {
  eligibleFiles: RepositoryTreeEntry[];
  excludedFiles: ExcludedRepositoryFile[];
}

export interface PrioritizedRepositoryFile {
  entry: RepositoryTreeEntry;
  score: number;
  reasons: string[];
}

export interface IndexingBudget {
  maxFiles: number;
  maxFileSizeBytes: number;
  maxTotalSizeBytes: number;
}

export type FileDeferralReason =
  | "unknown_size"
  | "file_size_limit"
  | "total_size_limit"
  | "file_count_limit";

export interface DeferredRepositoryFile {
  file: PrioritizedRepositoryFile;
  reason: FileDeferralReason;
}

export interface FileSelectionResult {
  selectedFiles: PrioritizedRepositoryFile[];
  deferredFiles: DeferredRepositoryFile[];
  totalSelectedBytes: number;
}

export type ContentValidationFailureReason =
  | "empty_content"
  | "binary_content"
  | "invalid_encoding"
  | "file_size_limit";

export type ContentValidationResult =
  | {
      valid: true;
      content: string;
      sizeBytes: number;
    }
  | {
      valid: false;
      reason: ContentValidationFailureReason;
    };

/** Chunk sizes and overlap are measured in UTF-8 bytes. */
export interface ChunkingConfig {
  targetChunkSizeBytes: number;
  maxChunkSizeBytes: number;
  overlapBytes: number;
}

export interface CodeChunk {
  filePath: string;
  language: string;
  /** Source text without embedding enrichment. */
  content: string;
  /** Zero-based within each file. */
  chunkIndex: number;
  /** One-based, inclusive line numbers. */
  startLine: number;
  endLine: number;
  /** UTF-8 byte size of content. */
  sizeBytes: number;
  /** Optional symbol metadata. */
  symbolName?: string;
  symbolType?: string;
}

export type ParserLanguage = "javascript" | "typescript" | "tsx";

export interface SyntaxPoint {
  row: number;
  column: number;
}

export interface SyntaxNode {
  type: string;
  name?: string;
  isNamed: boolean;
  isMissing: boolean;
  isError: boolean;
  hasError: boolean;
  /** UTF-16 code-unit offsets for JavaScript string slicing; end is exclusive. */
  startIndex: number;
  endIndex: number;
  /** Zero-based row and UTF-16 column for JavaScript strings. */
  startPosition: SyntaxPoint;
  endPosition: SyntaxPoint;
  children: SyntaxNode[];
}

export interface SyntaxIssue {
  kind: "error" | "missing";
  type: string;
  startIndex: number;
  endIndex: number;
  startPosition: SyntaxPoint;
  endPosition: SyntaxPoint;
}

export type ParseFailureReason =
  | "unsupported_language"
  | "initialization_failed"
  | "grammar_load_failed"
  | "parsing_failed";

export type ParseSourceResult =
  | {
      ok: true;
      language: ParserLanguage;
      rootNode: SyntaxNode;
      hasError: boolean;
      syntaxErrors: SyntaxIssue[];
    }
  | {
      ok: false;
      reason: ParseFailureReason;
      message: string;
    };

export type ChunkingFallbackReason =
  | ParseFailureReason
  | "syntax_errors"
  | "syntax_chunking_failed";

export type ChunkFileResult =
  | { strategy: "syntax"; chunks: CodeChunk[]; fallbackReason?: never }
  | { strategy: "text"; chunks: CodeChunk[]; fallbackReason?: ChunkingFallbackReason };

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
  | "requests_per_minute"
  | "requests_per_day"
  | "tokens_per_minute"
  | "indexing_tokens_per_minute";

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

export type EmbeddingExecutionDeferral = Extract<EmbeddingRateLimitResult, { reason: "temporarily_unavailable" }>;
export type EmbeddingExecutionRejection = Extract<EmbeddingRateLimitResult, { reason: "permanently_exceeds_capacity" }>;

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

export type EmbeddingRetryFailure = EmbeddingFailure | EmbeddingExecutionDeferral | EmbeddingExecutionRejection;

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
export type EmbeddingSchedulerStopReason = "non_retryable" | "exhausted" | "permanent_capacity" | "unexpected_error" | "scheduling_overflow";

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

export interface EmbeddingSchedulerOptions {
  executionService?: Pick<EmbeddingExecutionService, "executeBatchEmbedding">;
  retryPolicy?: EmbeddingRetryPolicy;
  clock?: () => number;
  setTimer?: (callback: () => void, delayMs: number) => unknown;
  clearTimer?: (timer: unknown) => void;
}

export interface EmbeddingScheduler {
  enqueue(batchId: string, batch: EmbeddingBatch): ScheduledEmbeddingBatch;
  enqueueBatch(batchId: string, batch: EmbeddingBatch): ScheduledEmbeddingBatch;
  getBatch(batchId: string): ScheduledEmbeddingBatch | undefined;
  getBatchState(batchId: string): ScheduledEmbeddingBatch | undefined;
  getState(batchId: string): ScheduledEmbeddingBatch | undefined;
  getBatches(): ScheduledEmbeddingBatch[];
  start(): void;
  stop(): void;
}

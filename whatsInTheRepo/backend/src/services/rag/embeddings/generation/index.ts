export { createEmbeddingService, generateEmbedding } from "./embedding";
export { createBatchEmbeddingService, generateBatchEmbeddings } from "./batch-embedding";
export type {
  BatchEmbeddingData,
  BatchEmbeddingDependencies,
  BatchEmbeddingResult,
  EmbeddingData,
  EmbeddingDependencies,
  EmbeddingErrorStatus,
  EmbeddingFailure,
  EmbeddingFailureReason,
  EmbeddingResult,
  IndexedEmbedding,
} from "./types";

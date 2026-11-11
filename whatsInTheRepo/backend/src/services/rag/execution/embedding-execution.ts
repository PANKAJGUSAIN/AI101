import { isRecord } from "../../../utils/validation";
import {
  createBatchEmbeddingService,
  generateBatchEmbeddings,
  validateEmbeddingBatch,
} from "../embeddings/generation/batch-embedding";
import { failure, generateEmbedding } from "../embeddings/generation/embedding";
import { createEmbeddingRateLimiter } from "./rate-limiting";
import { estimateTokenCount } from "../embeddings/token-estimation";

import { DEFAULT_EMBEDDING_BATCH_CONFIG } from "../embeddings";

import type { EmbeddingBatch } from "../embeddings";
import type {
  BatchEmbeddingExecutionResult,
  EmbeddingExecutionDependencies,
  EmbeddingExecutionService,
  QueryEmbeddingExecutionResult,
} from "./types";

export function createEmbeddingExecutionService(
  overrides: Partial<EmbeddingExecutionDependencies> = {},
): EmbeddingExecutionService {
  const rateLimiter = overrides.rateLimiter ?? createEmbeddingRateLimiter();
  const batchConfig =
    overrides.batchConfig === undefined ? DEFAULT_EMBEDDING_BATCH_CONFIG : overrides.batchConfig;
  const batchEmbedding =
    overrides.generateBatchEmbeddings ??
    (overrides.batchConfig
      ? createBatchEmbeddingService({ batchConfig })
      : generateBatchEmbeddings);
  const queryEmbedding = overrides.generateEmbedding ?? generateEmbedding;

  async function executeBatchEmbedding(
    batch: EmbeddingBatch,
  ): Promise<BatchEmbeddingExecutionResult> {
    const validation = validateEmbeddingBatch(batch, batchConfig);

    if (!validation.ok) {
      return validation;
    }

    const snapshot = validation.data;
    const reservation = rateLimiter.tryReserve({
      requestCount: snapshot.inputs.length,
      estimatedTokens: snapshot.totalEstimatedTokens,
      category: "indexing",
    });

    if (!reservation.ok) {
      return reservation;
    }

    return batchEmbedding(snapshot);
  }

  async function executeQueryEmbedding(text: string): Promise<QueryEmbeddingExecutionResult> {
    if (typeof text !== "string" || text.trim().length === 0) {
      return failure("invalid_input", 400);
    }

    if (!isRecord(batchConfig)) {
      return failure("configuration_error", 500);
    }

    const maxTokensPerInput = { ...DEFAULT_EMBEDDING_BATCH_CONFIG, ...batchConfig }
      .maxTokensPerInput;

    if (!Number.isSafeInteger(maxTokensPerInput) || maxTokensPerInput <= 0) {
      return failure("configuration_error", 500);
    }

    const estimatedTokens = estimateTokenCount(text);

    if (estimatedTokens > maxTokensPerInput) {
      return {
        ...failure("invalid_input", 400),
        message: "Embedding input exceeds the per-input token limit.",
      };
    }

    const reservation = rateLimiter.tryReserve({
      requestCount: 1,
      estimatedTokens,
      category: "query",
    });

    if (!reservation.ok) {
      return reservation;
    }

    return queryEmbedding(text);
  }

  return { executeBatchEmbedding, executeQueryEmbedding };
}

const defaultExecutionService = createEmbeddingExecutionService();

export const executeBatchEmbedding = defaultExecutionService.executeBatchEmbedding;
export const executeQueryEmbedding = defaultExecutionService.executeQueryEmbedding;

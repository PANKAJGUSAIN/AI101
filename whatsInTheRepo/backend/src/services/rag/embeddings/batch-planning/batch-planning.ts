import { isRecord } from "../../../../utils/validation";
import { estimateTokenCount } from "../token-estimation";

import type { EmbeddingBatch, EmbeddingBatchConfig } from "../types";
import type { EmbeddingBatchPlan } from "./types";

export function planEmbeddingBatches(
  inputs: readonly unknown[],
  config: EmbeddingBatchConfig,
): EmbeddingBatchPlan {
  if (!isRecord(config)) {
    throw new TypeError("Embedding batch config must be an object.");
  }

  for (const field of ["maxTokensPerInput", "maxTokensPerBatch", "maxInputsPerBatch"] as const) {
    if (
      typeof config[field] !== "number" ||
      !Number.isSafeInteger(config[field]) ||
      config[field] <= 0
    ) {
      throw new TypeError(`Embedding batch config ${field} must be a positive safe integer (> 0).`);
    }
  }

  if (!Array.isArray(inputs)) {
    throw new TypeError("Embedding inputs must be an array.");
  }

  const plan: EmbeddingBatchPlan = { batches: [], rejectedInputs: [] };
  let batch: EmbeddingBatch = { inputs: [], totalEstimatedTokens: 0 };

  for (const [inputIndex, text] of inputs.entries()) {
    if (typeof text !== "string" || text.trim().length === 0) {
      plan.rejectedInputs.push({ inputIndex, reason: "invalid_input" });
      continue;
    }

    const estimatedTokens = estimateTokenCount(text);

    if (estimatedTokens > config.maxTokensPerInput) {
      plan.rejectedInputs.push({ inputIndex, reason: "input_token_limit", estimatedTokens });
      continue;
    }

    if (estimatedTokens > config.maxTokensPerBatch) {
      plan.rejectedInputs.push({ inputIndex, reason: "batch_token_limit", estimatedTokens });
      continue;
    }

    if (
      batch.inputs.length > 0 &&
      (batch.inputs.length >= config.maxInputsPerBatch ||
        estimatedTokens > config.maxTokensPerBatch - batch.totalEstimatedTokens)
    ) {
      plan.batches.push(batch);
      batch = { inputs: [], totalEstimatedTokens: 0 };
    }

    batch.inputs.push({ inputIndex, text, estimatedTokens });
    batch.totalEstimatedTokens += estimatedTokens;
  }

  if (batch.inputs.length > 0) {
    plan.batches.push(batch);
  }

  return plan;
}

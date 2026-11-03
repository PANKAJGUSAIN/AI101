import type { EmbeddingBatch, RejectedEmbeddingInput } from "../types";

export interface EmbeddingBatchPlan {
  batches: EmbeddingBatch[];
  rejectedInputs: RejectedEmbeddingInput[];
}

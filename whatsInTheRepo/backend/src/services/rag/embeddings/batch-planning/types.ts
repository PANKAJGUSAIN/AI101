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

/** Conservative application budgets, not verified provider batch limits. */
export const DEFAULT_EMBEDDING_BATCH_CONFIG = {
  maxTokensPerInput: 8000,
  maxTokensPerBatch: 10000,
  maxInputsPerBatch: 20,
} as const;

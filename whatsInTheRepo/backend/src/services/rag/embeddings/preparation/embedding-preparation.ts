import { planEmbeddingBatches } from "../batch-planning/index";

import { DEFAULT_EMBEDDING_BATCH_CONFIG } from "../batch-planning/constants";

import type { FileProcessingSuccess } from "../../files/processing";
import type { EmbeddingBatchConfig } from "../types";
import type { EmbeddingInputSource, EmbeddingPreparationResult } from "./types";

export function prepareRepositoryEmbeddings(
  files: readonly FileProcessingSuccess[],
  config: EmbeddingBatchConfig = DEFAULT_EMBEDDING_BATCH_CONFIG,
): EmbeddingPreparationResult {
  if (!Array.isArray(files)) {
    throw new TypeError("Processed repository files must be an array.");
  }

  const inputs: string[] = [];
  const inputToChunk = new Map<number, EmbeddingInputSource>();

  for (const file of files) {
    if (
      !file ||
      !Array.isArray(file.chunks) ||
      !Array.isArray(file.embeddingInputs) ||
      file.chunks.length !== file.embeddingInputs.length
    ) {
      throw new TypeError("Each processed file must have matching chunks and embedding inputs.");
    }

    for (const [index, chunk] of file.chunks.entries()) {
      const inputIndex = inputs.length;

      inputs.push(file.embeddingInputs[index]);
      inputToChunk.set(inputIndex, { file: file.file, chunk });
    }
  }

  const plan = planEmbeddingBatches(inputs, config);

  return {
    batches: plan.batches,
    inputToChunk,
    rejectedInputs: plan.rejectedInputs.map((rejected) => {
      const source = inputToChunk.get(rejected.inputIndex);

      if (!source) {
        throw new Error("Embedding planner returned an unknown input index.");
      }

      return { ...rejected, ...source };
    }),
  };
}

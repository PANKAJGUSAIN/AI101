import type { CodeChunk } from "../../chunking/types";
import type { PrioritizedRepositoryFile } from "../../files/types";
import type { EmbeddingBatch, RejectedEmbeddingInput } from "../types";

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

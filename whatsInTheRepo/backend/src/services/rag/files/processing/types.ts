import type { fetchGitHubBlobBytes } from "../../../github";
import type { chunkFile } from "../../chunking/dispatcher";
import type { ChunkFileResult, ChunkingConfig, CodeChunk } from "../../chunking/types";
import type { formatDocumentEmbeddingInput } from "../../embeddings/retrieval-input";
import type { DeferredRepositoryFile, PrioritizedRepositoryFile } from "../types";
import type { ContentValidationFailureReason, validateFileContent } from "../validation";

export interface FileProcessingOptions {
  maxFileSizeBytes?: number;
  chunkingConfig?: ChunkingConfig;
  language?: string;
}

export interface FileProcessingDependencies {
  fetchBytes: typeof fetchGitHubBlobBytes;
  validate: typeof validateFileContent;
  chunk: typeof chunkFile;
  format: typeof formatDocumentEmbeddingInput;
}

export interface RepositoryFilesProcessingOptions extends FileProcessingOptions {
  maxTotalSizeBytes?: number;
  concurrency?: number;
}

export interface FileProcessingSuccess {
  ok: true;
  file: PrioritizedRepositoryFile;
  sizeBytes: number;
  strategy: ChunkFileResult["strategy"];
  fallbackReason?: Extract<ChunkFileResult, { strategy: "text" }>["fallbackReason"];
  chunks: CodeChunk[];
  embeddingInputs: string[];
}

export type FileProcessingFailure =
  | {
      ok: false;
      file: PrioritizedRepositoryFile;
      stage: "retrieval";
      reason: "retrieval_failed";
      statusCode: number;
      message: string;
    }
  | {
      ok: false;
      file: PrioritizedRepositoryFile;
      stage: "validation";
      reason: ContentValidationFailureReason | "not_a_file";
    }
  | {
      ok: false;
      file: PrioritizedRepositoryFile;
      stage: "retrieval" | "validation" | "processing";
      reason: "unexpected_error";
      message: string;
    };

export type FileProcessingResult = FileProcessingSuccess | FileProcessingFailure;

export interface ValidatedRepositoryFile {
  ok: true;
  file: PrioritizedRepositoryFile;
  content: string;
  sizeBytes: number;
}

export type FileRetrievalResult = ValidatedRepositoryFile | FileProcessingFailure;

export interface RepositoryFilesProcessingResult {
  processedFiles: FileProcessingSuccess[];
  failedFiles: FileProcessingFailure[];
  deferredFiles: DeferredRepositoryFile[];
  totalProcessedBytes: number;
}

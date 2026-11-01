import type { fetchGitHubBlobBytes, RepositoryTreeEntry } from "../../github";
import type { chunkFile } from "../chunking/dispatcher";
import type { ChunkFileResult, ChunkingConfig, CodeChunk } from "../chunking/types";
import type { formatDocumentEmbeddingInput } from "../embeddings/retrieval-input";
import type { validateFileContent } from "./content-validation";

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

export interface FilePreparationResult extends FileSelectionResult {
  excludedFiles: ExcludedRepositoryFile[];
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
  maxConcurrency?: number;
}

export type RepositoryFileProcessingOptions = RepositoryFilesProcessingOptions;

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
  | { ok: false; file: PrioritizedRepositoryFile; stage: "retrieval"; reason: "retrieval_failed"; statusCode: number; message: string }
  | { ok: false; file: PrioritizedRepositoryFile; stage: "validation"; reason: ContentValidationFailureReason | "not_a_file" }
  | { ok: false; file: PrioritizedRepositoryFile; stage: "retrieval" | "validation" | "processing"; reason: "unexpected_error"; message: string };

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

export type RepositoryFileProcessingResult = RepositoryFilesProcessingResult;

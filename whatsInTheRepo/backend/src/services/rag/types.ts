import type { RepositoryTreeEntry } from "../github";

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

/** Chunk sizes and overlap are measured in UTF-8 bytes. */
export interface ChunkingConfig {
  targetChunkSizeBytes: number;
  maxChunkSizeBytes: number;
  overlapBytes: number;
}

export interface CodeChunk {
  filePath: string;
  language: string;
  /** Source text without embedding enrichment. */
  content: string;
  /** Zero-based within each file. */
  chunkIndex: number;
  /** One-based, inclusive line numbers. */
  startLine: number;
  endLine: number;
  /** UTF-8 byte size of content. */
  sizeBytes: number;
  /** Optional symbol metadata. */
  symbolName?: string;
  symbolType?: string;
}

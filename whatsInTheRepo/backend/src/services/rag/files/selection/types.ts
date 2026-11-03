import type { RepositoryTreeEntry } from "../../../github";
import type { ExcludedRepositoryFile } from "../filtering";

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

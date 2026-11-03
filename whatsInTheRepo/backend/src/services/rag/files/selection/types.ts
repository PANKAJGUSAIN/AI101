import type { ExcludedRepositoryFile } from "../filtering";
import type { DeferredRepositoryFile, PrioritizedRepositoryFile } from "../types";

export interface IndexingBudget {
  maxFiles: number;
  maxFileSizeBytes: number;
  maxTotalSizeBytes: number;
}

export interface FileSelectionResult {
  selectedFiles: PrioritizedRepositoryFile[];
  deferredFiles: DeferredRepositoryFile[];
  totalSelectedBytes: number;
}

export interface FilePreparationResult extends FileSelectionResult {
  excludedFiles: ExcludedRepositoryFile[];
}

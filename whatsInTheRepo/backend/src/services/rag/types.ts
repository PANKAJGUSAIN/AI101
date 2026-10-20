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

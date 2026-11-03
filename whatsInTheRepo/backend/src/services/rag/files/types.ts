import type { RepositoryTreeEntry } from "../../github";

export interface PrioritizedRepositoryFile {
  entry: RepositoryTreeEntry;
  score: number;
  reasons: string[];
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

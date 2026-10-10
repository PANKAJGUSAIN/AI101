import type { RepositoryMetadata, RepositoryTreeEntry } from "../github";
import type { RepositoryTreeNode } from "./tree";

export interface ParsedRepositoryUrl {
  owner: string;
  repository: string;
  repositoryUrl: string;
}

export type RepositoryInitializationState =
  | "initializing"
  | "completed"
  | "failed";

export type RepositoryInitializationStage =
  | "fetching_metadata"
  | "fetching_tree_sha"
  | "fetching_file_tree"
  | "building_file_tree"
  | "storing_repository"
  | "completed"
  | "failed";

export interface RepositoryRecord {
  repositoryId: string;
  owner: string;
  name: string;
  repositoryUrl: string;
  createdAt: string;
  status: RepositoryInitializationState;
  currentStage: RepositoryInitializationStage;
  progress: number;
  repository: RepositoryMetadata | null;
  treeSha: string | null;
  flatTree: RepositoryTreeEntry[] | null;
  tree: RepositoryTreeNode[] | null;
  treeTruncated: boolean;
  error?: string;
}

export interface RepositoryStatusResponse {
  repositoryId: string;
  status: RepositoryInitializationState;
  currentStage: RepositoryInitializationStage;
  progress: number;
  repository?: RepositoryMetadata;
  tree?: RepositoryTreeNode[];
  error?: string;
}

export type RepositoryUrlValidationResult =
  | { valid: true; data: ParsedRepositoryUrl }
  | { valid: false; message: string };

export type CreateRepositoryResult =
  | { ok: true; data: { repositoryId: string } }
  | { ok: false; statusCode: 400; message: string };

export type GetRepositoryStatusResult =
  | { ok: true; data: RepositoryStatusResponse }
  | { ok: false; statusCode: 404; message: string };

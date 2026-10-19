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

export type RepositoryMetadataRecord = Omit<RepositoryRecord, "flatTree" | "tree">;

export type GetRepositoryFromDatabaseResult =
  | { ok: true; data: RepositoryMetadataRecord }
  | { ok: false; statusCode: 404 | 500; message: string };

export type GetRepositoryFilesFromDatabaseResult =
  | { ok: true; data: RepositoryTreeEntry[] }
  | { ok: false; statusCode: 500; message: string };

export type GetRepositoryFilesByPathsResult =
  | { ok: true; data: RepositoryTreeEntry[] }
  | { ok: false; statusCode: 500; message: string };

export interface RepositoryStatusResponse {
  repositoryId: string;
  status: RepositoryInitializationState;
  currentStage: RepositoryInitializationStage;
  progress: number;
  repository?: RepositoryMetadata;
  tree?: RepositoryTreeNode[];
  error?: string;
}

export interface RepositoryFileSelection {
  repositoryId: string;
  path: string;
}

export interface RepositoryFileContentSuccess {
  path: string;
  content: string;
  success: true;
}

export interface RepositoryFileContentFailure {
  path: string;
  success: false;
  error: string;
}

export type RepositoryFileContentResult =
  | RepositoryFileContentSuccess
  | RepositoryFileContentFailure;

export interface RepositoryFileContentsResponse {
  files: RepositoryFileContentResult[];
}

export type RepositoryUrlValidationResult =
  | { valid: true; data: ParsedRepositoryUrl }
  | { valid: false; message: string };

export type CreateRepositoryResult =
  | { ok: true; data: { repositoryId: string } }
  | { ok: false; statusCode: 400 | 500; message: string };

export type GetRepositoryStatusResult =
  | { ok: true; data: RepositoryStatusResponse }
  | { ok: false; statusCode: 400 | 404 | 500; message: string };

export type GetRepositoryFileContentsResult =
  | { ok: true; data: RepositoryFileContentsResponse }
  | { ok: false; statusCode: 400 | 404 | 409 | 500; message: string };

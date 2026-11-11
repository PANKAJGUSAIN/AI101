import type { RepositoryMetadata, RepositoryTreeEntry } from "../github";
import type { IndexingBudget } from "../rag/files/selection/types";
import type { executeRepositoryEmbeddings } from "../rag/execution/embedding-orchestration";
import type { prepareRepositoryEmbeddings } from "../rag/embeddings/preparation";
import type { prepareRepositoryFiles } from "../rag/files/selection";
import type { processRepositoryFiles } from "../rag/files/processing";
import type { stageProgress } from "./constants";
import type {
  claimRepositoryIndexing,
  persistRepositoryChunks,
  updateRepositoryIndexing,
} from "./store";
import type { RepositoryTreeNode } from "./tree";

export interface ParsedRepositoryUrl {
  owner: string;
  repository: string;
  repositoryUrl: string;
}

export type RepositoryInitializationState = "initializing" | "completed" | "failed";

export type RepositoryInitializationStage = keyof typeof stageProgress | "failed";

export type RepositoryIndexingStatus = "pending" | "indexing" | "completed" | "partial" | "failed";
export type RepositoryIndexingStage =
  | "pending"
  | "preparing_files"
  | "processing_files"
  | "preparing_embeddings"
  | "generating_embeddings"
  | "persisting_chunks"
  | "completed"
  | "partial"
  | "failed";

export interface RepositoryIndexingState {
  indexingStatus: RepositoryIndexingStatus;
  indexingStage: RepositoryIndexingStage;
  indexingProgress: number;
  indexingError: string | null;
}

export interface RepositoryIndexingEvent extends RepositoryIndexingState {
  repositoryId: string;
}

export type OpenRepositoryIndexingEventsResult =
  | { ok: true; unsubscribe: () => void }
  | { ok: false; statusCode: 400 | 404 | 500; message: string };

export type ClaimRepositoryIndexingResult =
  { ok: true; claimed: boolean } | { ok: false; statusCode: 500; message: string };

export interface RepositoryIndexingDependencies {
  claimRepositoryIndexing: typeof claimRepositoryIndexing;
  updateRepositoryIndexing: typeof updateRepositoryIndexing;
  prepareRepositoryFiles: typeof prepareRepositoryFiles;
  processRepositoryFiles: typeof processRepositoryFiles;
  prepareRepositoryEmbeddings: typeof prepareRepositoryEmbeddings;
  executeRepositoryEmbeddings: typeof executeRepositoryEmbeddings;
  persistRepositoryChunks: typeof persistRepositoryChunks;
  budget: IndexingBudget;
}

export interface RepositoryRecord extends Partial<RepositoryIndexingState> {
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
  { ok: true; data: RepositoryTreeEntry[] } | { ok: false; statusCode: 500; message: string };

export type GetRepositoryFilesByPathsResult =
  { ok: true; data: RepositoryTreeEntry[] } | { ok: false; statusCode: 500; message: string };

export type RepositoryChunkPersistenceFailureReason =
  | "invalid_repository_id"
  | "invalid_input"
  | "invalid_chunk"
  | "invalid_vector"
  | "duplicate_input_index"
  | "duplicate_chunk"
  | "missing_file_mapping"
  | "file_mapping_mismatch"
  | "lookup_failed"
  | "database_write_failed"
  | "unconfirmed_write";

export interface PersistedRepositoryChunk {
  inputIndex: number;
  fileId: string;
  filePath: string;
  chunkIndex: number;
  chunkId: string;
}

export interface RepositoryChunkPersistenceFailure {
  inputIndex?: number;
  filePath?: string;
  chunkIndex?: number;
  reason: RepositoryChunkPersistenceFailureReason;
  message: string;
}

export interface RepositoryChunkPersistenceData {
  persistedChunks: PersistedRepositoryChunk[];
  failedChunks: RepositoryChunkPersistenceFailure[];
}

export type PersistRepositoryChunksResult =
  | { ok: true; data: RepositoryChunkPersistenceData }
  | {
      ok: false;
      statusCode: 400 | 404 | 409 | 500;
      message: string;
      data: RepositoryChunkPersistenceData;
    };

export interface RepositoryStatusResponse extends Partial<RepositoryIndexingState> {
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
  RepositoryFileContentSuccess | RepositoryFileContentFailure;

export interface RepositoryFileContentsResponse {
  files: RepositoryFileContentResult[];
}

export type RepositoryUrlValidationResult =
  { valid: true; data: ParsedRepositoryUrl } | { valid: false; message: string };

export type CreateRepositoryResult =
  | { ok: true; data: { repositoryId: string } }
  | { ok: false; statusCode: 400 | 500; message: string };

export type GetRepositoryStatusResult =
  | { ok: true; data: RepositoryStatusResponse }
  | { ok: false; statusCode: 400 | 404 | 500; message: string };

export type GetRepositoryFileContentsResult =
  | { ok: true; data: RepositoryFileContentsResponse }
  | { ok: false; statusCode: 400 | 404 | 409 | 500; message: string };

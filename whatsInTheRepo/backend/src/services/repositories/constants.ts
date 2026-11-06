export const REPOSITORY_FILES_BATCH_SIZE = 500;
export const REPOSITORY_FILES_READ_PAGE_SIZE = 500;
export const REPOSITORY_FILES_LOOKUP_BATCH_SIZE = 50;
export const MAX_CONCURRENT_FILE_FETCHES = 5;
export const REPOSITORY_CHUNKS_BATCH_SIZE = 100;
export const INDEXING_SSE_HEARTBEAT_MS = 15_000;

export const stageProgress = {
  fetching_metadata: 50,
  fetching_tree_sha: 70,
  fetching_file_tree: 80,
  building_file_tree: 90,
  storing_repository: 95,
  completed: 100,
} as const;

export const indexingStageProgress = {
  pending: 0,
  preparing_files: 10,
  processing_files: 30,
  preparing_embeddings: 50,
  generating_embeddings: 70,
  persisting_chunks: 85,
  completed: 100,
  partial: 100,
} as const;

export const messages = {
  missingId: "Repository ID is required.",
  invalidId: "Repository ID must be a valid UUID.",
  missingFile: "File not found in repository.",
  missingUrl: "repositoryUrl is required.",
  invalidUrl: "repositoryUrl must be a valid HTTPS GitHub repository URL.",
  missingSegments: "repositoryUrl must include both an owner and repository name.",
  persistence: "Unable to persist repository initialization. Please try again.",
  lookup: "Unable to retrieve repository. Please try again later.",
  filesLookup: "Unable to retrieve repository files. Please try again later.",
  chunksInvalid: "Repository chunks contain invalid input.",
  chunksMissing: "Repository file mappings were not found.",
  chunksConflict: "Repository chunk mappings conflict with existing data.",
  chunksPersistence: "Unable to persist repository chunks. Please try again later.",
  indexingPersistence: "Unable to persist repository indexing status.",
  indexingFailed: "Repository indexing failed unexpectedly.",
  indexingNoChunks: "No usable repository chunks could be persisted.",
  indexingPartial: "Some repository chunks could not be indexed.",
} as const;

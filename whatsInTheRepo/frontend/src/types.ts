export interface RepositoryMetadata {
  repositoryName: string
  description: string
  primaryLanguage: string
  defaultBranch: string
  fileCount: number
}

export interface RepositoryStatusMetadata {
  name: string
  fullName: string
  description?: string | null
  defaultBranch: string
  language: string | null
  stargazersCount?: number
  forksCount?: number
  visibility?: string
  htmlUrl: string
}

export interface RepositoryTreeFileNode {
  name: string
  path: string
  type: 'file'
  sha: string
  size?: number
}

export interface RepositoryTreeDirectoryNode {
  name: string
  path: string
  type: 'directory'
  sha: string
  children: RepositoryTreeNode[]
}

export type RepositoryTreeNode =
  | RepositoryTreeDirectoryNode
  | RepositoryTreeFileNode

export interface RepositoryInitializationStatusResponse {
  repositoryId: string
  status: 'initializing' | 'completed' | 'failed'
  currentStage:
    | 'fetching_metadata'
    | 'fetching_tree_sha'
    | 'fetching_file_tree'
    | 'building_file_tree'
    | 'storing_repository'
    | 'completed'
    | 'failed'
  progress: number
  repository?: RepositoryStatusMetadata
  tree?: RepositoryTreeNode[]
  error?: string
}

export type RepositoryIndexingStatus =
  | 'pending'
  | 'indexing'
  | 'completed'
  | 'partial'
  | 'failed'

export type RepositoryIndexingStage =
  | 'pending'
  | 'preparing_files'
  | 'processing_files'
  | 'preparing_embeddings'
  | 'generating_embeddings'
  | 'persisting_chunks'
  | 'completed'
  | 'partial'
  | 'failed'

export interface RepositoryIndexingEvent {
  repositoryId: string
  indexingStatus: RepositoryIndexingStatus
  indexingStage: RepositoryIndexingStage
  indexingProgress: number
  indexingError: string | null
}

export type RepositoryIndexingConnection =
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected'
  | 'closed'

export interface RepositoryFileSelection {
  repositoryId: string
  path: string
}

export interface RepositoryFileContentSuccess {
  path: string
  content: string
  success: true
}

export interface RepositoryFileContentFailure {
  path: string
  success: false
  error: string
}

export type RepositoryFileContentResult =
  | RepositoryFileContentSuccess
  | RepositoryFileContentFailure

export interface RepositoryFileContentsResponse {
  files: RepositoryFileContentResult[]
}

export interface RepositoryInitializationAcceptedResponse {
  repositoryId: string
}

export interface RepositoryApiErrorResponse {
  message: string
}

export interface GitHubRepository {
  owner: string
  name: string
}

export interface RecentRepository extends GitHubRepository {
  lastExplored: string
  language: string
  status: 'Indexed'
}

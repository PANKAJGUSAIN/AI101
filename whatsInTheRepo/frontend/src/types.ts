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
  defaultBranch: string
  language: string | null
  htmlUrl: string
}

export interface RepositoryInitializationStatusResponse {
  repositoryId: string
  status: 'initializing' | 'completed' | 'failed'
  currentStage:
    | 'fetching_metadata'
    | 'storing_repository'
    | 'completed'
    | 'failed'
  progress: number
  repository?: RepositoryStatusMetadata
  error?: string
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

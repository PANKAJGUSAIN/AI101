import type {
  GitHubRepository,
  RepositoryApiErrorResponse,
  RepositoryIndexingEvent,
  RepositoryIndexingStage,
  RepositoryIndexingStatus,
  RepositoryInitializationAcceptedResponse,
  RepositoryInitializationStatusResponse,
  RepositoryFileContentsResponse,
  RepositoryStatusMetadata,
  RepositoryTreeNode,
} from './types'

export function isRepositoryApiErrorResponse(
  value: unknown,
): value is RepositoryApiErrorResponse {
  return isRecord(value) && typeof value.message === 'string'
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

export function isRepositoryInitializationAcceptedResponse(
  value: unknown,
): value is RepositoryInitializationAcceptedResponse {
  return (
    isRecord(value) &&
    typeof value.repositoryId === 'string' &&
    value.repositoryId.length > 0
  )
}

export function isRepositoryInitializationStatusResponse(
  value: unknown,
): value is RepositoryInitializationStatusResponse {
  if (
    !isRecord(value) ||
    typeof value.repositoryId !== 'string' ||
    typeof value.progress !== 'number' ||
    !isRepositoryInitializationState(value.status) ||
    !isRepositoryInitializationStage(value.currentStage)
  ) {
    return false
  }

  if (
    value.repository !== undefined &&
    !isRepositoryStatusMetadata(value.repository)
  ) {
    return false
  }

  if (value.tree !== undefined && !isRepositoryTree(value.tree)) {
    return false
  }

  if (
    value.status === 'completed' &&
    (value.repository === undefined || value.tree === undefined)
  ) {
    return false
  }

  return value.error === undefined || typeof value.error === 'string'
}

export function isRepositoryIndexingEvent(
  value: unknown,
): value is RepositoryIndexingEvent {
  if (
    !isRecord(value) ||
    typeof value.repositoryId !== 'string' ||
    value.repositoryId.trim().length === 0 ||
    !isRepositoryIndexingStatus(value.indexingStatus) ||
    !isRepositoryIndexingStage(value.indexingStage) ||
    typeof value.indexingProgress !== 'number' ||
    !Number.isFinite(value.indexingProgress) ||
    value.indexingProgress < 0 ||
    value.indexingProgress > 100 ||
    (value.indexingError !== null && typeof value.indexingError !== 'string')
  ) {
    return false
  }

  if (value.indexingStatus === 'indexing') {
    return (
      value.indexingStage !== 'pending' &&
      value.indexingStage !== 'completed' &&
      value.indexingStage !== 'partial' &&
      value.indexingStage !== 'failed'
    )
  }

  return value.indexingStage === value.indexingStatus
}

function isRepositoryIndexingStatus(value: unknown): value is RepositoryIndexingStatus {
  return value === 'pending' || value === 'indexing' ||
    value === 'completed' || value === 'partial' || value === 'failed'
}

function isRepositoryIndexingStage(value: unknown): value is RepositoryIndexingStage {
  return value === 'pending' || value === 'preparing_files' ||
    value === 'processing_files' || value === 'preparing_embeddings' ||
    value === 'generating_embeddings' || value === 'persisting_chunks' ||
    value === 'completed' || value === 'partial' || value === 'failed'
}

export function isRepositoryFileContentsResponse(
  value: unknown,
): value is RepositoryFileContentsResponse {
  return (
    isRecord(value) &&
    Array.isArray(value.files) &&
    value.files.every(isRepositoryFileContentResult)
  )
}

function isRepositoryFileContentResult(
  value: unknown,
): value is RepositoryFileContentsResponse['files'][number] {
  if (
    !isRecord(value) ||
    typeof value.path !== 'string' ||
    value.path.length === 0
  ) {
    return false
  }

  if (value.success === true) {
    return typeof value.content === 'string'
  }

  return (
    value.success === false &&
    typeof value.error === 'string' &&
    value.error.length > 0
  )
}

function isRepositoryTree(value: unknown): value is RepositoryTreeNode[] {
  return Array.isArray(value) && value.every(isRepositoryTreeNode)
}

function isRepositoryTreeNode(value: unknown): value is RepositoryTreeNode {
  if (
    !isRecord(value) ||
    typeof value.name !== 'string' ||
    value.name.length === 0 ||
    typeof value.path !== 'string' ||
    value.path.length === 0 ||
    typeof value.sha !== 'string' ||
    value.sha.length === 0
  ) {
    return false
  }

  if (value.type === 'file') {
    return (
      (value.size === undefined ||
        (typeof value.size === 'number' &&
          Number.isFinite(value.size) &&
          value.size >= 0)) &&
      value.children === undefined
    )
  }

  return value.type === 'directory' && isRepositoryTree(value.children)
}

function isRepositoryStatusMetadata(
  value: unknown,
): value is RepositoryStatusMetadata {
  return (
    isRecord(value) &&
    typeof value.name === 'string' &&
    typeof value.fullName === 'string' &&
    (value.description === undefined ||
      typeof value.description === 'string' ||
      value.description === null) &&
    typeof value.defaultBranch === 'string' &&
    (typeof value.language === 'string' || value.language === null) &&
    (value.stargazersCount === undefined ||
      typeof value.stargazersCount === 'number') &&
    (value.forksCount === undefined || typeof value.forksCount === 'number') &&
    (value.visibility === undefined || typeof value.visibility === 'string') &&
    typeof value.htmlUrl === 'string'
  )
}

function isRepositoryInitializationState(
  value: unknown,
): value is RepositoryInitializationStatusResponse['status'] {
  return (
    value === 'initializing' || value === 'completed' || value === 'failed'
  )
}

function isRepositoryInitializationStage(
  value: unknown,
): value is RepositoryInitializationStatusResponse['currentStage'] {
  return (
    value === 'fetching_metadata' ||
    value === 'fetching_tree_sha' ||
    value === 'fetching_file_tree' ||
    value === 'building_file_tree' ||
    value === 'storing_repository' ||
    value === 'completed' ||
    value === 'failed'
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseGitHubRepositoryUrl(
  value: string,
): GitHubRepository | null {
  let url: URL

  try {
    url = new URL(value.trim())
  } catch {
    return null
  }

  if (
    url.protocol !== 'https:' ||
    url.hostname.toLowerCase() !== 'github.com' ||
    url.port ||
    url.username ||
    url.password
  ) {
    return null
  }

  const [owner, repository, ...extraSegments] = url.pathname
    .split('/')
    .filter(Boolean)

  if (
    !owner ||
    !repository ||
    extraSegments.length > 0 ||
    !/^[a-z\d-]+$/i.test(owner)
  ) {
    return null
  }

  const name = repository.replace(/\.git$/i, '')

  if (!/^[a-z\d._-]+$/i.test(name) || name === '.' || name === '..') {
    return null
  }

  return { owner, name }
}

export function repositoryPath(repository: GitHubRepository): string {
  return `/repo/${encodeURIComponent(`${repository.owner}/${repository.name}`)}`
}

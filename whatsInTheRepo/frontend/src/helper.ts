import type {
  GitHubRepository,
  RepositoryApiErrorResponse,
  RepositoryInitializationAcceptedResponse,
  RepositoryInitializationStatusResponse,
  RepositoryStatusMetadata,
} from './types'

export function isRepositoryApiErrorResponse(
  value: unknown,
): value is RepositoryApiErrorResponse {
  return isRecord(value) && typeof value.message === 'string'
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

  return value.error === undefined || typeof value.error === 'string'
}

function isRepositoryStatusMetadata(
  value: unknown,
): value is RepositoryStatusMetadata {
  return (
    isRecord(value) &&
    typeof value.name === 'string' &&
    typeof value.fullName === 'string' &&
    typeof value.defaultBranch === 'string' &&
    (typeof value.language === 'string' || value.language === null) &&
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

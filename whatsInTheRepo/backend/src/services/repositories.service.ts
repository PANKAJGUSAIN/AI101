import type {
  RepositoryUrlValidationResponse,
  RepositoryUrlValidationResult,
} from '../types/repository'

const invalidUrlMessage =
  'repositoryUrl must be a valid HTTPS GitHub repository URL.'
const ownerAndRepositoryMessage =
  'repositoryUrl must include both an owner and repository name.'

export function parseGitHubRepositoryUrl(
  body: unknown,
): RepositoryUrlValidationResult {
  if (!isRecord(body)) {
    return { valid: false, message: 'Request body must be a JSON object.' }
  }

  const repositoryUrl = body.repositoryUrl
  if (repositoryUrl === undefined) {
    return { valid: false, message: 'repositoryUrl is required.' }
  }

  if (typeof repositoryUrl !== 'string') {
    return { valid: false, message: 'repositoryUrl must be a string.' }
  }

  const input = repositoryUrl.trim()
  if (input.length === 0) {
    return { valid: false, message: 'repositoryUrl is required.' }
  }

  if (/[?#\\]/.test(input)) {
    return { valid: false, message: invalidUrlMessage }
  }

  let url: URL
  try {
    url = new URL(input)
  } catch {
    return { valid: false, message: invalidUrlMessage }
  }

  if (
    url.protocol !== 'https:' ||
    url.hostname !== 'github.com' ||
    url.username.length > 0 ||
    url.password.length > 0 ||
    url.port.length > 0
  ) {
    return { valid: false, message: invalidUrlMessage }
  }

  const path = url.pathname.endsWith('/')
    ? url.pathname.slice(0, -1)
    : url.pathname
  const encodedSegments = path.split('/').slice(1)

  if (encodedSegments.length !== 2 || encodedSegments.some((part) => !part)) {
    return { valid: false, message: ownerAndRepositoryMessage }
  }

  let owner: string
  let repository: string
  try {
    owner = decodeURIComponent(encodedSegments[0])
    repository = decodeURIComponent(encodedSegments[1])
  } catch {
    return { valid: false, message: invalidUrlMessage }
  }

  if (!isValidPathSegment(owner) || !isValidPathSegment(repository)) {
    return { valid: false, message: invalidUrlMessage }
  }

  if (repository.endsWith('.git')) {
    repository = repository.slice(0, -4)
  }

  if (repository.length === 0) {
    return { valid: false, message: ownerAndRepositoryMessage }
  }

  const data: RepositoryUrlValidationResponse = {
    message: 'GitHub repository URL is valid',
    owner,
    repository,
    repositoryUrl: `https://github.com/${owner}/${repository}`,
  }

  return { valid: true, data }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isValidPathSegment(value: string): boolean {
  return (
    value.length > 0 &&
    value !== '.' &&
    value !== '..' &&
    /^[A-Za-z0-9._-]+$/.test(value)
  )
}

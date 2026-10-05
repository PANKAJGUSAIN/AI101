import type { GitHubRepository } from './types'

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

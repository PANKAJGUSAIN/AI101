import {
  isRepositoryApiErrorResponse,
  isRepositoryFileContentsResponse,
  isRepositoryInitializationStatusResponse,
} from '../helper'

import type {
  RepositoryFileContentsResponse,
  RepositoryFileSelection,
  RepositoryInitializationStatusResponse,
} from '../types'

export const repositoriesApiUrl = 'http://localhost:5000/api/repositories'

export function repositoryIndexingEventsUrl(repositoryId: string): string {
  return `${repositoriesApiUrl}/${encodeURIComponent(repositoryId)}/indexing/events`
}

export async function fetchRepositoryInitializationStatus(
  repositoryId: string,
  signal?: AbortSignal,
): Promise<RepositoryInitializationStatusResponse> {
  const response = await fetch(
    `${repositoriesApiUrl}/${encodeURIComponent(repositoryId)}/status`,
    signal ? { signal } : {},
  )
  const result: unknown = await response.json()

  if (!response.ok) {
    throw new Error(
      isRepositoryApiErrorResponse(result)
        ? result.message
        : 'Unable to retrieve repository initialization status.',
    )
  }

  if (!isRepositoryInitializationStatusResponse(result)) {
    throw new Error('The RepoMind API returned an invalid status response.')
  }

  return result
}

export async function fetchRepositoryFileContents(
  repositoryId: string,
  files: RepositoryFileSelection[],
  signal?: AbortSignal,
): Promise<RepositoryFileContentsResponse> {
  const response = await fetch(
    `${repositoriesApiUrl}/${encodeURIComponent(repositoryId)}/files`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ files }),
      signal,
    },
  )
  const result: unknown = await response.json()

  if (!response.ok) {
    throw new Error(
      isRepositoryApiErrorResponse(result)
        ? result.message
        : 'Unable to retrieve repository file contents.',
    )
  }

  if (!isRepositoryFileContentsResponse(result)) {
    throw new Error('The RepoMind API returned an invalid file response.')
  }

  return result
}

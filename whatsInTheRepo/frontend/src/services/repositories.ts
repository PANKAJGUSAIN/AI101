import {
  isRepositoryApiErrorResponse,
  isRepositoryInitializationStatusResponse,
} from '../helper'

import type { RepositoryInitializationStatusResponse } from '../types'

export const repositoriesApiUrl = 'http://localhost:5000/api/repositories'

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

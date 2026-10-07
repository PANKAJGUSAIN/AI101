import type { RepositoryRecord } from './types'

const repositories = new Map<string, RepositoryRecord>()

export function storeRepository(repository: RepositoryRecord): void {
  repositories.set(repository.repositoryId, { ...repository })
}

export function getRepositoryById(
  repositoryId: string,
): RepositoryRecord | undefined {
  const repository = repositories.get(repositoryId)
  if (!repository) {
    return undefined
  }

  return {
    ...repository,
    repository: repository.repository ? { ...repository.repository } : null,
  }
}

import { supabase } from '../../config/supabase'

import type { RepositoryRecord } from './types'

const repositories = new Map<string, RepositoryRecord>()

export async function insertRepository(repository: RepositoryRecord): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from('repositories')
      .insert({
        repository_id: repository.repositoryId,
        owner: repository.owner,
        name: repository.name,
        repository_url: repository.repositoryUrl,
        created_at: repository.createdAt,
        status: repository.status,
        current_stage: repository.currentStage,
        progress: repository.progress,
        repository_metadata: repository.repository,
        tree_sha: repository.treeSha,
        tree_truncated: repository.treeTruncated,
        error: repository.error ?? null,
      })
      .select('repository_id')
      .single()

    return !error && data?.repository_id === repository.repositoryId
  } catch {
    return false
  }
}

export async function updateRepository(repository: RepositoryRecord): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from('repositories')
      .update({
        status: repository.status,
        current_stage: repository.currentStage,
        progress: repository.progress,
        repository_metadata: repository.repository,
        tree_sha: repository.treeSha,
        tree_truncated: repository.treeTruncated,
        error: repository.error ?? null,
      })
      .eq('repository_id', repository.repositoryId)
      .select('repository_id')
      .single()

    return !error && data?.repository_id === repository.repositoryId
  } catch {
    return false
  }
}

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

import { supabase } from '../../config/supabase'

import type { RepositoryTreeEntry } from '../github'
import type { RepositoryRecord } from './types'

const repositories = new Map<string, RepositoryRecord>()
const REPOSITORY_FILES_BATCH_SIZE = 500

function getRepositoryFilesErrorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error
    && typeof error.code === 'string' && /^[0-9A-Z]{5}$/.test(error.code)) {
    return error.code
  }

  return undefined
}

async function cleanupRepositoryFiles(repositoryId: string): Promise<void> {
  try {
    const { error } = await supabase
      .from('repository_files')
      .delete()
      .eq('repository_id', repositoryId)

    if (error) {
      console.error('Failed to clean up repository files.', {
        repositoryId,
        code: getRepositoryFilesErrorCode(error),
      })
    }
  } catch (error) {
    console.error('Failed to clean up repository files.', {
      repositoryId,
      code: getRepositoryFilesErrorCode(error),
    })
  }
}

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

export async function insertRepositoryFiles(
  repositoryId: string,
  entries: RepositoryTreeEntry[],
): Promise<boolean> {
  let batchStart = 0

  try {
    for (; batchStart < entries.length; batchStart += REPOSITORY_FILES_BATCH_SIZE) {
      const batch = entries.slice(batchStart, batchStart + REPOSITORY_FILES_BATCH_SIZE)
      const { error } = await supabase
        .from('repository_files')
        .insert(batch.map((entry) => ({
          repository_id: repositoryId,
          path: entry.path,
          type: entry.type,
          sha: entry.sha,
          size: entry.size ?? null,
        })))

      if (error) {
        throw error
      }
    }

    return true
  } catch (error) {
    console.error('Failed to insert repository files.', {
      repositoryId,
      batchStart,
      code: getRepositoryFilesErrorCode(error),
    })
    await cleanupRepositoryFiles(repositoryId)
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

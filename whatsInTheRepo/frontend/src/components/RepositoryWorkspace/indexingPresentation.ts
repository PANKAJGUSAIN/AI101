import type { RepositoryIndexingStage, RepositoryIndexingStatus } from '../../types'

export const indexingStageLabels: Record<RepositoryIndexingStage, string> = {
  pending: 'Waiting to start indexing',
  preparing_files: 'Preparing files',
  processing_files: 'Processing source code',
  preparing_embeddings: 'Preparing embeddings',
  generating_embeddings: 'Generating embeddings',
  persisting_chunks: 'Saving embeddings',
  completed: 'Repository indexed successfully',
  partial: 'Repository partially indexed. Some files may not be searchable.',
  failed: 'Indexing failed. Repository browsing remains available.',
}

export const indexingStatusLabels: Record<RepositoryIndexingStatus, string> = {
  pending: 'Waiting to start indexing.',
  indexing: 'Indexing repository',
  completed: 'Repository indexed successfully.',
  partial: 'Repository partially indexed. Some files may not be searchable.',
  failed: 'Indexing failed. Repository browsing remains available.',
}

export function getIndexingChatMessage(status: RepositoryIndexingStatus): string {
  if (status === 'indexing') {
    return 'Indexing is in progress. Some files may not be searchable yet.'
  }

  if (status === 'completed') {
    return 'Repository ready. Indexed source files are available for future chat answers.'
  }

  if (status === 'pending') {
    return 'Waiting to start indexing. Repository browsing is available.'
  }

  return indexingStatusLabels[status]
}

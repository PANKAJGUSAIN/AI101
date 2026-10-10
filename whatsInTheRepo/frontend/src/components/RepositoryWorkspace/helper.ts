import { countRepositoryFiles } from '../RepositoryExplorer/helper'

import type {
  RepositoryMetadata,
  RepositoryStatusMetadata,
  RepositoryTreeNode,
} from '../../types'

export function createWorkspaceRepositoryMetadata(
  repository: RepositoryStatusMetadata,
  tree: RepositoryTreeNode[],
): RepositoryMetadata {
  return {
    repositoryName: repository.fullName,
    description: repository.description ?? 'No description available.',
    primaryLanguage: repository.language ?? 'Unknown',
    defaultBranch: repository.defaultBranch,
    fileCount: countRepositoryFiles(tree),
  }
}

export interface RepositoryMetadata {
  repositoryName: string
  description: string
  primaryLanguage: string
  defaultBranch: string
  fileCount: number
}

export interface GitHubRepository {
  owner: string
  name: string
}

export interface RecentRepository extends GitHubRepository {
  lastExplored: string
  language: string
  status: 'Indexed'
}

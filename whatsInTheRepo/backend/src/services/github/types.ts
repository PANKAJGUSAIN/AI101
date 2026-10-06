export interface GitHubRepositoryApiResponse {
  name: string
  full_name: string
  description: string | null
  default_branch: string
  language: string | null
  stargazers_count: number
  forks_count: number
  visibility: string
  html_url: string
}

export interface RepositoryMetadata {
  name: string
  fullName: string
  description: string | null
  defaultBranch: string
  language: string | null
  stargazersCount: number
  forksCount: number
  visibility: string
  htmlUrl: string
}

export type RepositoryMetadataResult =
  | { ok: true; data: RepositoryMetadata }
  | { ok: false; statusCode: 404 | 429 | 502; message: string }

export interface ParsedRepositoryUrl {
  owner: string
  repository: string
  repositoryUrl: string
}

export type RepositoryUrlValidationResult =
  | { valid: true; data: ParsedRepositoryUrl }
  | { valid: false; message: string }

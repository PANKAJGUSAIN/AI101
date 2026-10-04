export interface RepositoryUrlValidationResponse {
  message: 'GitHub repository URL is valid'
  owner: string
  repository: string
  repositoryUrl: string
}

export interface RepositoryUrlValidationErrorResponse {
  message: string
}

export type RepositoryUrlValidationResult =
  | { valid: true; data: RepositoryUrlValidationResponse }
  | { valid: false; message: string }

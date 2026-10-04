import type { Request, Response } from 'express'

import { parseGitHubRepositoryUrl } from '../services/repositories.service'
import type {
  RepositoryUrlValidationErrorResponse,
  RepositoryUrlValidationResponse,
} from '../types/repository'

export function validateRepositoryUrl(
  request: Request,
  response: Response<
    RepositoryUrlValidationResponse | RepositoryUrlValidationErrorResponse
  >,
): void {
  const result = parseGitHubRepositoryUrl(request.body)

  if (!result.valid) {
    response.status(400).json({ message: result.message })
    return
  }

  response.status(200).json(result.data)
}

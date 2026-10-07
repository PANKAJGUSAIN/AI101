import type { Request, Response } from "express";

import {
  createRepository,
  getRepositoryInitializationStatus,
} from "../services/repositories";

import type { RepositoryStatusResponse } from "../services/repositories";
import type { RepositoryApiErrorResponse } from "../types/repository";

export async function createRepositoryRecord(
  request: Request,
  response: Response<{ repositoryId: string } | RepositoryApiErrorResponse>,
): Promise<void> {
  const result = await createRepository(request.body);

  if (!result.ok) {
    response.status(result.statusCode).json({ message: result.message });
    return;
  }

  response.status(202).json(result.data);
}

export function getRepositoryStatus(
  request: Request<{ repositoryId: string }>,
  response: Response<RepositoryStatusResponse | RepositoryApiErrorResponse>,
): void {
  const result = getRepositoryInitializationStatus(request.params.repositoryId);

  if (!result.ok) {
    response.status(result.statusCode).json({ message: result.message });
    return;
  }

  response.status(200).json(result.data);
}

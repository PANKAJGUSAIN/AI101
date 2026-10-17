import type { Request, Response } from "express";

import {
  createRepository,
  fetchRepositoryFileContents,
  getRepositoryInitializationStatus,
} from "../services/repositories";

import type {
  RepositoryFileContentsResponse,
  RepositoryStatusResponse,
} from "../services/repositories";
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

export async function getRepositoryStatus(
  request: Request<{ repositoryId: string }>,
  response: Response<RepositoryStatusResponse | RepositoryApiErrorResponse>,
): Promise<void> {
  const result = await getRepositoryInitializationStatus(request.params.repositoryId);

  if (!result.ok) {
    response.status(result.statusCode).json({ message: result.message });
    return;
  }

  response.status(200).json(result.data);
}

export async function getRepositoryFileContents(
  request: Request<{ repositoryId: string }>,
  response: Response<
    RepositoryFileContentsResponse | RepositoryApiErrorResponse
  >,
): Promise<void> {
  const result = await fetchRepositoryFileContents(
    request.params.repositoryId,
    request.body,
  );

  if (!result.ok) {
    response.status(result.statusCode).json({ message: result.message });
    return;
  }

  response.status(200).json(result.data);
}

import type { Request, Response } from "express";

import { fetchGitHubRepositoryMetadata } from "../services/github";
import { parseGitHubRepositoryUrl } from "../services/repositories";

import type { RepositoryMetadata } from "../services/github";
import type { RepositoryApiErrorResponse } from "../types/repository";

export async function getRepositoryMetadata(
  request: Request,
  response: Response<RepositoryMetadata | RepositoryApiErrorResponse>,
): Promise<void> {
  const validationResult = parseGitHubRepositoryUrl(request.body);

  if (!validationResult.valid) {
    response.status(400).json({ message: validationResult.message });
    return;
  }

  const metadataResult = await fetchGitHubRepositoryMetadata(
    validationResult.data.owner,
    validationResult.data.repository,
  );

  if (!metadataResult.ok) {
    response
      .status(metadataResult.statusCode)
      .json({ message: metadataResult.message });
    return;
  }

  response.status(200).json(metadataResult.data);
}

import * as crypto from "node:crypto";

import { isRecord, isValidRepositoryId, isValidRepositoryPathSegment } from "./helper";
import { initializeRepository } from "./initialization";
import {
  getRepositoryFilesFromDatabase,
  getRepositoryFromDatabase,
  insertRepository,
} from "./store";
import { buildRepositoryTree } from "./tree";
import type {
  CreateRepositoryResult,
  GetRepositoryStatusResult,
  ParsedRepositoryUrl,
  RepositoryRecord,
  RepositoryStatusResponse,
  RepositoryUrlValidationResult,
} from "./types";

const invalidUrlMessage =
  "repositoryUrl must be a valid HTTPS GitHub repository URL.";
const ownerAndRepositoryMessage =
  "repositoryUrl must include both an owner and repository name.";

export function parseGitHubRepositoryUrl(
  body: unknown,
): RepositoryUrlValidationResult {
  if (!isRecord(body)) {
    return { valid: false, message: "Request body must be a JSON object." };
  }

  const repositoryUrl = body.repositoryUrl;
  if (repositoryUrl === undefined) {
    return { valid: false, message: "repositoryUrl is required." };
  }

  if (typeof repositoryUrl !== "string") {
    return { valid: false, message: "repositoryUrl must be a string." };
  }

  const input = repositoryUrl.trim();
  if (input.length === 0) {
    return { valid: false, message: "repositoryUrl is required." };
  }

  if (/[?#\\]/.test(input)) {
    return { valid: false, message: invalidUrlMessage };
  }

  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return { valid: false, message: invalidUrlMessage };
  }

  if (
    url.protocol !== "https:" ||
    url.hostname !== "github.com" ||
    url.username.length > 0 ||
    url.password.length > 0 ||
    url.port.length > 0
  ) {
    return { valid: false, message: invalidUrlMessage };
  }

  const path = url.pathname.endsWith("/")
    ? url.pathname.slice(0, -1)
    : url.pathname;
  const encodedSegments = path.split("/").slice(1);

  if (encodedSegments.length !== 2 || encodedSegments.some((part) => !part)) {
    return { valid: false, message: ownerAndRepositoryMessage };
  }

  let owner: string;
  let repository: string;
  try {
    owner = decodeURIComponent(encodedSegments[0]);
    repository = decodeURIComponent(encodedSegments[1]);
  } catch {
    return { valid: false, message: invalidUrlMessage };
  }

  if (
    !isValidRepositoryPathSegment(owner) ||
    !isValidRepositoryPathSegment(repository)
  ) {
    return { valid: false, message: invalidUrlMessage };
  }

  if (repository.endsWith(".git")) {
    repository = repository.slice(0, -4);
  }

  if (repository.length === 0) {
    return { valid: false, message: ownerAndRepositoryMessage };
  }

  const data: ParsedRepositoryUrl = {
    owner,
    repository,
    repositoryUrl: `https://github.com/${owner}/${repository}`,
  };

  return { valid: true, data };
}

export async function createRepository(
  body: unknown,
): Promise<CreateRepositoryResult> {
  const validationResult = parseGitHubRepositoryUrl(body);

  if (!validationResult.valid) {
    return {
      ok: false,
      statusCode: 400,
      message: validationResult.message,
    };
  }

  const repositoryId = crypto.randomUUID();

  const repository: RepositoryRecord = {
    repositoryId,
    owner: validationResult.data.owner,
    name: validationResult.data.repository,
    repositoryUrl: validationResult.data.repositoryUrl,
    createdAt: new Date().toISOString(),
    status: "initializing",
    currentStage: "fetching_metadata",
    progress: 50,
    repository: null,
    treeSha: null,
    flatTree: null,
    tree: null,
    treeTruncated: false,
  };

  const inserted = await insertRepository(repository);
  if (!inserted) {
    return {
      ok: false,
      statusCode: 500,
      message: "Unable to create repository. Please try again later.",
    };
  }

  setImmediate(() => {
    void initializeRepository(repository).catch(() => {
      console.error("Repository initialization failed unexpectedly.", { repositoryId });
    });
  });

  return { ok: true, data: { repositoryId } };
}

export async function getRepositoryInitializationStatus(
  repositoryId: string,
): Promise<GetRepositoryStatusResult> {
  if (!isValidRepositoryId(repositoryId)) {
    return {
      ok: false,
      statusCode: 400,
      message: "Repository ID must be a valid UUID.",
    };
  }

  const result = await getRepositoryFromDatabase(repositoryId.toLowerCase());
  if (!result.ok) {
    return result;
  }

  const record = result.data;
  const data: RepositoryStatusResponse = {
    repositoryId: record.repositoryId,
    status: record.status,
    currentStage: record.currentStage,
    progress: record.progress,
  };

  if (record.repository) {
    data.repository = { ...record.repository };
  }

  if (record.status === "failed" && record.error !== undefined) {
    data.error = record.error;
  }

  if (record.status === "completed") {
    const files = await getRepositoryFilesFromDatabase(record.repositoryId);
    if (!files.ok) {
      return files;
    }

    try {
      data.tree = buildRepositoryTree(files.data);
    } catch {
      return {
        ok: false,
        statusCode: 500,
        message: "Unable to build repository tree. Please try again later.",
      };
    }
  }

  return { ok: true, data };
}

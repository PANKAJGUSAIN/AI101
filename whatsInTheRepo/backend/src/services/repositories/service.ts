import * as crypto from "node:crypto";

import {
  fetchGitHubRepositoryMetadata,
  fetchGitHubRepositoryTreeSha,
} from "../github";
import { isRecord, isValidRepositoryPathSegment } from "./helper";
import { getRepositoryById, storeRepository } from "./store";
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
  };

  storeRepository(repository);
  setImmediate(() => {
    void initializeRepository(repositoryId);
  });

  return { ok: true, data: { repositoryId } };
}

export function getRepositoryInitializationStatus(
  repositoryId: string,
): GetRepositoryStatusResult {
  const record = getRepositoryById(repositoryId);
  if (!record) {
    return {
      ok: false,
      statusCode: 404,
      message: "Repository initialization was not found.",
    };
  }

  const data: RepositoryStatusResponse = {
    repositoryId: record.repositoryId,
    status: record.status,
    currentStage: record.currentStage,
    progress: record.progress,
  };

  if (record.status === "completed" && record.repository) {
    data.repository = {
      name: record.repository.name,
      fullName: record.repository.fullName,
      defaultBranch: record.repository.defaultBranch,
      language: record.repository.language,
      htmlUrl: record.repository.htmlUrl,
    };
  }

  if (record.status === "failed" && record.error) {
    data.error = record.error;
  }

  return { ok: true, data };
}

async function initializeRepository(repositoryId: string): Promise<void> {
  const record = getRepositoryById(repositoryId);
  if (!record) {
    return;
  }

  let currentRecord = record;

  try {
    // Stage 1: fetch repository metadata.
    const metadataResult = await fetchGitHubRepositoryMetadata(
      record.owner,
      record.name,
    );

    if (!metadataResult.ok) {
      storeRepository({
        ...record,
        status: "failed",
        currentStage: "failed",
        error: metadataResult.message,
      });
      return;
    }

    // Stage 2: fetch the default branch commit's tree SHA.
    currentRecord = {
      ...record,
      currentStage: "fetching_tree_sha",
      progress: 70,
      repository: metadataResult.data,
    };
    storeRepository(currentRecord);

    const treeShaResult = await fetchGitHubRepositoryTreeSha(
      record.owner,
      record.name,
      metadataResult.data.defaultBranch,
    );

    if (!treeShaResult.ok) {
      storeRepository({
        ...currentRecord,
        status: "failed",
        currentStage: "failed",
        error: treeShaResult.message,
      });
      return;
    }

    currentRecord = {
      ...currentRecord,
      progress: 80,
      treeSha: treeShaResult.data.treeSha,
    };
    storeRepository(currentRecord);
  } catch {
    storeRepository({
      ...currentRecord,
      status: "failed",
      currentStage: "failed",
      error: "Repository initialization failed unexpectedly. Please try again.",
    });
  }
}

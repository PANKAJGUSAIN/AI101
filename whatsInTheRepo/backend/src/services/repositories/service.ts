import * as crypto from "node:crypto";

import {
  fetchGitHubRepositoryMetadata,
  fetchGitHubRepositoryTree,
  fetchGitHubRepositoryTreeSha,
} from "../github";
import { isRecord, isValidRepositoryPathSegment } from "./helper";
import {
  getRepositoryById,
  getRepositoryFilesFromDatabase,
  getRepositoryFromDatabase,
  insertRepository,
  insertRepositoryFiles,
  storeRepository,
  updateRepository,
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
import type { RepositoryTreeNode } from "./tree";

const invalidUrlMessage =
  "repositoryUrl must be a valid HTTPS GitHub repository URL.";
const ownerAndRepositoryMessage =
  "repositoryUrl must include both an owner and repository name.";
const persistenceFailureMessage =
  "Unable to persist repository initialization. Please try again.";
const repositoryIdPattern =
  /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/i;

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

  storeRepository(repository);
  setImmediate(() => {
    void initializeRepository(repositoryId).catch(() => {
      console.error("Repository initialization failed unexpectedly.", { repositoryId });
    });
  });

  return { ok: true, data: { repositoryId } };
}

export async function getRepositoryInitializationStatus(
  repositoryId: string,
): Promise<GetRepositoryStatusResult> {
  if (!repositoryIdPattern.test(repositoryId)) {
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

async function persistRepositoryUpdate(repository: RepositoryRecord): Promise<boolean> {
  if (await updateRepository(repository)) {
    storeRepository(repository);
    return true;
  }

  console.error("Failed to persist repository initialization update.", {
    repositoryId: repository.repositoryId,
    currentStage: repository.currentStage,
  });

  if (repository.status === "failed") {
    storeRepository(repository);
    return false;
  }

  const failedRepository: RepositoryRecord = {
    ...(getRepositoryById(repository.repositoryId) ?? repository),
    status: "failed",
    currentStage: "failed",
    error: persistenceFailureMessage,
  };

  if (!(await updateRepository(failedRepository))) {
    console.error("Failed to persist repository initialization failure.", {
      repositoryId: repository.repositoryId,
      currentStage: failedRepository.currentStage,
    });
  }

  storeRepository(failedRepository);
  return false;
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
      currentRecord.owner,
      currentRecord.name,
    );

    if (!metadataResult.ok) {
      await persistRepositoryUpdate({
        ...currentRecord,
        status: "failed",
        currentStage: "failed",
        error: metadataResult.message,
      });
      return;
    }

    currentRecord = {
      ...currentRecord,
      currentStage: "fetching_tree_sha",
      progress: 70,
      repository: metadataResult.data,
    };
    if (!(await persistRepositoryUpdate(currentRecord))) {
      return;
    }

    // Stage 2: fetch the default branch commit's tree SHA.
    const treeShaResult = await fetchGitHubRepositoryTreeSha(
      currentRecord.owner,
      currentRecord.name,
      metadataResult.data.defaultBranch,
    );

    if (!treeShaResult.ok) {
      await persistRepositoryUpdate({
        ...currentRecord,
        status: "failed",
        currentStage: "failed",
        error: treeShaResult.message,
      });
      return;
    }

    const treeSha = treeShaResult.data.treeSha;
    currentRecord = {
      ...currentRecord,
      currentStage: "fetching_file_tree",
      progress: 80,
      treeSha,
    };
    if (!(await persistRepositoryUpdate(currentRecord))) {
      return;
    }

    // Stage 3: fetch the recursive repository file tree.
    const treeResult = await fetchGitHubRepositoryTree(
      currentRecord.owner,
      currentRecord.name,
      treeSha,
    );

    if (!treeResult.ok) {
      await persistRepositoryUpdate({
        ...currentRecord,
        status: "failed",
        currentStage: "failed",
        error: treeResult.message,
      });
      return;
    }

    if (treeResult.data.truncated) {
      await persistRepositoryUpdate({
        ...currentRecord,
        status: "failed",
        currentStage: "failed",
        treeTruncated: true,
        error:
          "GitHub returned an incomplete repository tree because the recursive tree response was truncated.",
      });
      return;
    }

    currentRecord = {
      ...currentRecord,
      currentStage: "building_file_tree",
      progress: 90,
      flatTree: treeResult.data.tree,
      treeTruncated: false,
    };
    if (!(await persistRepositoryUpdate(currentRecord))) {
      return;
    }

    // Stage 4: create repository Tree
    let nestedTree: RepositoryTreeNode[];
    try {
      nestedTree = buildRepositoryTree(treeResult.data.tree);
    } catch {
      currentRecord = {
        ...currentRecord,
        status: "failed",
        currentStage: "failed",
        error:
          "Unable to build the nested repository structure from GitHub's file tree.",
      };
      await persistRepositoryUpdate(currentRecord);
      return;
    }

    currentRecord = {
      ...currentRecord,
      currentStage: "storing_repository",
      progress: 95,
      tree: nestedTree,
    };
    if (!(await persistRepositoryUpdate(currentRecord))) {
      return;
    }

    if (!(await insertRepositoryFiles(repositoryId, treeResult.data.tree))) {
      await persistRepositoryUpdate({
        ...currentRecord,
        status: "failed",
        currentStage: "failed",
        error: "Unable to store repository files. Please try again.",
      });
      return;
    }

    currentRecord = {
      ...currentRecord,
      status: "completed",
      currentStage: "completed",
      progress: 100,
    };
    await persistRepositoryUpdate(currentRecord);
  } catch {
    await persistRepositoryUpdate({
      ...currentRecord,
      status: "failed",
      currentStage: "failed",
      error: "Repository initialization failed unexpectedly. Please try again.",
    });
  }
}

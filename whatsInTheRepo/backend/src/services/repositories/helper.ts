import { isRecord } from "../../utils/validation";

import { stageProgress } from "./constants";

import type { RepositoryMetadata, RepositoryTreeEntry } from "../github";
import type {
  RepositoryInitializationStage,
  RepositoryInitializationState,
  RepositoryIndexingStage,
  RepositoryIndexingStatus,
  RepositoryMetadataRecord,
} from "./types";

const repositoryIdPattern =
  /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/i;

export function normalizeRepositoryId(value: unknown): string | undefined {
  return typeof value === "string" && repositoryIdPattern.test(value)
    ? value.toLowerCase()
    : undefined;
}

export function initializationStage(currentStage: keyof typeof stageProgress) {
  return { currentStage, progress: stageProgress[currentStage] };
}

export function isValidRepositoryPathSegment(value: string): boolean {
  return value.length > 0 && value !== "." && value !== ".." && /^[A-Za-z0-9._-]+$/.test(value);
}

export function parseRepositoryDatabaseRecord(
  value: unknown,
  repositoryId: string,
): RepositoryMetadataRecord | undefined {
  if (
    !isRecord(value) ||
    !isNonEmptyString(value.repository_id) ||
    value.repository_id !== repositoryId ||
    !isNonEmptyString(value.owner) ||
    !isNonEmptyString(value.name) ||
    !isHttpUrl(value.repository_url) ||
    !isNonEmptyString(value.created_at) ||
    Number.isNaN(Date.parse(value.created_at)) ||
    !isRepositoryState(value.status) ||
    !isRepositoryStage(value.current_stage) ||
    !isProgress(value.progress) ||
    (value.tree_sha !== null && !isNonEmptyString(value.tree_sha)) ||
    typeof value.tree_truncated !== "boolean" ||
    (value.error !== null && typeof value.error !== "string") ||
    (value.indexing_status !== undefined && !isIndexingStatus(value.indexing_status)) ||
    (value.indexing_stage !== undefined && !isIndexingStage(value.indexing_stage)) ||
    (value.indexing_progress !== undefined && !isProgress(value.indexing_progress)) ||
    (value.indexing_error !== undefined && !isNullableString(value.indexing_error))
  ) {
    return undefined;
  }

  const repository = parseRepositoryMetadata(value.repository_metadata);

  if (repository === undefined) {
    return undefined;
  }

  return {
    repositoryId: value.repository_id,
    owner: value.owner,
    name: value.name,
    repositoryUrl: value.repository_url,
    createdAt: value.created_at,
    status: value.status,
    currentStage: value.current_stage,
    progress: value.progress,
    repository,
    treeSha: value.tree_sha,
    treeTruncated: value.tree_truncated,
    error: value.error ?? undefined,
    ...(value.indexing_status === undefined
      ? {}
      : { indexingStatus: value.indexing_status as RepositoryIndexingStatus }),
    ...(value.indexing_stage === undefined
      ? {}
      : { indexingStage: value.indexing_stage as RepositoryIndexingStage }),
    ...(value.indexing_progress === undefined
      ? {}
      : { indexingProgress: value.indexing_progress as number }),
    ...(value.indexing_error === undefined
      ? {}
      : { indexingError: value.indexing_error as string | null }),
  };
}

export function parseRepositoryTreeEntry(value: unknown): RepositoryTreeEntry | undefined {
  if (
    !isRecord(value) ||
    !isNonEmptyString(value.path) ||
    (value.type !== "blob" && value.type !== "tree") ||
    !isNonEmptyString(value.sha) ||
    (value.size !== null &&
      (typeof value.size !== "number" || !Number.isSafeInteger(value.size) || value.size < 0))
  ) {
    return undefined;
  }

  return {
    path: value.path,
    type: value.type,
    sha: value.sha,
    ...(value.size === null ? {} : { size: value.size }),
  };
}

function parseRepositoryMetadata(value: unknown): RepositoryMetadata | null | undefined {
  if (value === null) {
    return null;
  }

  if (
    !isRecord(value) ||
    !isNonEmptyString(value.name) ||
    !isNonEmptyString(value.fullName) ||
    !isNullableString(value.description) ||
    !isNonEmptyString(value.defaultBranch) ||
    !isNullableString(value.language) ||
    !isNonNegativeInteger(value.stargazersCount) ||
    !isNonNegativeInteger(value.forksCount) ||
    !isNonEmptyString(value.visibility) ||
    !isHttpUrl(value.htmlUrl)
  ) {
    return undefined;
  }

  return {
    name: value.name,
    fullName: value.fullName,
    description: value.description,
    defaultBranch: value.defaultBranch,
    language: value.language,
    stargazersCount: value.stargazersCount,
    forksCount: value.forksCount,
    visibility: value.visibility,
    htmlUrl: value.htmlUrl,
  };
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isHttpUrl(value: unknown): value is string {
  if (!isNonEmptyString(value)) {
    return false;
  }

  try {
    const url = new URL(value);

    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isProgress(value: unknown): value is number {
  return isNonNegativeInteger(value) && value <= 100;
}

function isRepositoryState(value: unknown): value is RepositoryInitializationState {
  return value === "initializing" || value === "completed" || value === "failed";
}

function isRepositoryStage(value: unknown): value is RepositoryInitializationStage {
  return value === "failed" || (typeof value === "string" && Object.hasOwn(stageProgress, value));
}

function isIndexingStatus(value: unknown): value is RepositoryIndexingStatus {
  return (
    value === "pending" ||
    value === "indexing" ||
    value === "completed" ||
    value === "partial" ||
    value === "failed"
  );
}

function isIndexingStage(value: unknown): value is RepositoryIndexingStage {
  return (
    value === "pending" ||
    value === "preparing_files" ||
    value === "processing_files" ||
    value === "preparing_embeddings" ||
    value === "generating_embeddings" ||
    value === "persisting_chunks" ||
    value === "completed" ||
    value === "partial" ||
    value === "failed"
  );
}

export function isTerminalIndexingStatus(status: RepositoryIndexingStatus): boolean {
  return status === "completed" || status === "partial" || status === "failed";
}

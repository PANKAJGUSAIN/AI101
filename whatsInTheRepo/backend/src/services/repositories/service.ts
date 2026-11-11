import * as crypto from "node:crypto";

import { isRecord } from "../../utils/validation";
import { initializationStage, isValidRepositoryPathSegment, normalizeRepositoryId } from "./helper";
import { repositoryIndexingEvent, subscribeRepositoryIndexing } from "./indexing-events";
import { initializeRepository } from "./initialization";
import {
  getRepositoryFilesFromDatabase,
  getRepositoryFromDatabase,
  insertRepository,
} from "./store";
import { buildRepositoryTree } from "./tree";

import { messages } from "./constants";

import type {
  CreateRepositoryResult,
  GetRepositoryStatusResult,
  OpenRepositoryIndexingEventsResult,
  ParsedRepositoryUrl,
  RepositoryIndexingEvent,
  RepositoryRecord,
  RepositoryStatusResponse,
  RepositoryUrlValidationResult,
} from "./types";

export function parseGitHubRepositoryUrl(body: unknown): RepositoryUrlValidationResult {
  if (!isRecord(body)) {
    return { valid: false, message: "Request body must be a JSON object." };
  }

  const repositoryUrl = body.repositoryUrl;

  if (repositoryUrl === undefined) {
    return { valid: false, message: messages.missingUrl };
  }

  if (typeof repositoryUrl !== "string") {
    return { valid: false, message: "repositoryUrl must be a string." };
  }

  const input = repositoryUrl.trim();

  if (input.length === 0) {
    return { valid: false, message: messages.missingUrl };
  }

  if (/[?#\\]/.test(input)) {
    return { valid: false, message: messages.invalidUrl };
  }

  let url: URL;

  try {
    url = new URL(input);
  } catch {
    return { valid: false, message: messages.invalidUrl };
  }

  if (
    url.protocol !== "https:" ||
    url.hostname !== "github.com" ||
    url.username.length > 0 ||
    url.password.length > 0 ||
    url.port.length > 0
  ) {
    return { valid: false, message: messages.invalidUrl };
  }

  const path = url.pathname.endsWith("/") ? url.pathname.slice(0, -1) : url.pathname;
  const encodedSegments = path.split("/").slice(1);

  if (encodedSegments.length !== 2 || encodedSegments.some((part) => !part)) {
    return { valid: false, message: messages.missingSegments };
  }

  let owner: string;
  let repository: string;

  try {
    owner = decodeURIComponent(encodedSegments[0]);
    repository = decodeURIComponent(encodedSegments[1]);
  } catch {
    return { valid: false, message: messages.invalidUrl };
  }

  if (!isValidRepositoryPathSegment(owner) || !isValidRepositoryPathSegment(repository)) {
    return { valid: false, message: messages.invalidUrl };
  }

  if (repository.endsWith(".git")) {
    repository = repository.slice(0, -4);
  }

  if (repository.length === 0) {
    return { valid: false, message: messages.missingSegments };
  }

  const data: ParsedRepositoryUrl = {
    owner,
    repository,
    repositoryUrl: `https://github.com/${owner}/${repository}`,
  };

  return { valid: true, data };
}

export async function createRepository(body: unknown): Promise<CreateRepositoryResult> {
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
    ...initializationStage("fetching_metadata"),
    repository: null,
    treeSha: null,
    flatTree: null,
    tree: null,
    treeTruncated: false,
    indexingStatus: "pending",
    indexingStage: "pending",
    indexingProgress: 0,
    indexingError: null,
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
  const normalizedRepositoryId = normalizeRepositoryId(repositoryId);

  if (!normalizedRepositoryId) {
    return {
      ok: false,
      statusCode: 400,
      message: messages.invalidId,
    };
  }

  const result = await getRepositoryFromDatabase(normalizedRepositoryId);

  if (!result.ok) {
    return result;
  }

  const record = result.data;
  const data: RepositoryStatusResponse = {
    repositoryId: record.repositoryId,
    status: record.status,
    currentStage: record.currentStage,
    progress: record.progress,
    ...(record.indexingStatus === undefined ? {} : { indexingStatus: record.indexingStatus }),
    ...(record.indexingStage === undefined ? {} : { indexingStage: record.indexingStage }),
    ...(record.indexingProgress === undefined ? {} : { indexingProgress: record.indexingProgress }),
    ...(record.indexingError === undefined ? {} : { indexingError: record.indexingError }),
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
      console.error("Failed to build repository tree.", { repositoryId });

      return {
        ok: false,
        statusCode: 500,
        message: "Unable to build repository tree. Please try again later.",
      };
    }
  }

  return { ok: true, data };
}

export async function openRepositoryIndexingEvents(
  repositoryId: string,
  listener: (event: RepositoryIndexingEvent) => void,
  signal?: AbortSignal,
): Promise<OpenRepositoryIndexingEventsResult> {
  const id = normalizeRepositoryId(repositoryId);

  if (!id) {
    return { ok: false, statusCode: 400, message: messages.invalidId };
  }

  let ready = false;
  let closed = false;
  let lastRevision = 0;
  let lastState: RepositoryIndexingEvent | undefined;
  let latest: { event: RepositoryIndexingEvent; revision: number } | undefined;
  const remove = subscribeRepositoryIndexing(id, (notification) => {
    if (closed || notification.revision <= lastRevision) {
      return;
    }

    if (!ready) {
      latest = notification;

      return;
    }

    lastRevision = notification.revision;
    deliver(notification.event);
  });
  const unsubscribe = () => {
    closed = true;
    remove();
    signal?.removeEventListener("abort", unsubscribe);
  };

  if (signal?.aborted) {
    unsubscribe();

    return { ok: true, unsubscribe };
  }

  signal?.addEventListener("abort", unsubscribe, { once: true });

  function deliver(event: RepositoryIndexingEvent): void {
    const terminal =
      event.indexingStatus === "completed" ||
      event.indexingStatus === "partial" ||
      event.indexingStatus === "failed";

    if (
      lastState &&
      ((!terminal && event.indexingProgress < lastState.indexingProgress) ||
        (event.indexingStatus === lastState.indexingStatus &&
          event.indexingStage === lastState.indexingStage &&
          event.indexingProgress === lastState.indexingProgress &&
          event.indexingError === lastState.indexingError))
    ) {
      return;
    }

    lastState = event;
    listener(event);
  }

  try {
    const result = await getRepositoryFromDatabase(id);

    if (closed) {
      return { ok: true, unsubscribe };
    }

    if (!result.ok) {
      unsubscribe();

      return result;
    }

    const initial = repositoryIndexingEvent(id, result.data);

    ready = true;
    if (latest) {
      lastRevision = latest.revision;
      if (
        latest.event.indexingProgress >= initial.indexingProgress ||
        latest.event.indexingStatus === "completed" ||
        latest.event.indexingStatus === "partial" ||
        latest.event.indexingStatus === "failed"
      ) {
        deliver(latest.event);
      } else {
        deliver(initial);
      }
    } else {
      deliver(initial);
    }

    return { ok: true, unsubscribe };
  } catch {
    const wasClosed = closed || signal?.aborted === true;

    unsubscribe();
    if (wasClosed) {
      return { ok: true, unsubscribe };
    }

    console.error("Failed to open repository indexing events.", { repositoryId: id });

    return { ok: false, statusCode: 500, message: messages.lookup };
  }
}

import type { Request, Response } from "express";

import {
  createRepository,
  fetchRepositoryFileContents,
  getRepositoryInitializationStatus,
  openRepositoryIndexingEvents,
} from "../services/repositories";

import { INDEXING_SSE_HEARTBEAT_MS } from "../services/repositories/constants";

import type {
  RepositoryFileContentsResponse,
  RepositoryIndexingEvent,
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
  response: Response<RepositoryFileContentsResponse | RepositoryApiErrorResponse>,
): Promise<void> {
  const result = await fetchRepositoryFileContents(request.params.repositoryId, request.body);

  if (!result.ok) {
    response.status(result.statusCode).json({ message: result.message });

    return;
  }

  response.status(200).json(result.data);
}

export async function getRepositoryIndexingEvents(
  request: Request<{ repositoryId: string }>,
  response: Response,
): Promise<void> {
  let unsubscribe: (() => void) | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let opened = false;
  let closed = false;
  const abort = new AbortController();

  function cleanup(): void {
    if (closed) {
      return;
    }

    closed = true;
    if (heartbeat) {
      clearInterval(heartbeat);
    }

    const remove = unsubscribe;

    unsubscribe = undefined;
    remove?.();
    abort.abort();
  }

  function close(): void {
    if (closed) {
      return;
    }

    cleanup();
    try {
      response.end();
    } catch {
      /* The client may already be disconnected. */
    }
  }

  function send(event: RepositoryIndexingEvent): void {
    if (closed || response.destroyed) {
      return;
    }

    try {
      if (!opened) {
        response.status(200);
        response.setHeader("Content-Type", "text/event-stream; charset=utf-8");
        response.setHeader("Cache-Control", "no-cache, no-transform");
        response.setHeader("Connection", "keep-alive");
        response.setHeader("X-Accel-Buffering", "no");
        response.flushHeaders();
        opened = true;
        heartbeat = setInterval(() => {
          if (closed || response.destroyed) {
            cleanup();

            return;
          }

          try {
            response.write(": heartbeat\n\n");
          } catch {
            close();
          }
        }, INDEXING_SSE_HEARTBEAT_MS);
      }

      response.write(`event: indexing-status\ndata: ${JSON.stringify(event)}\n\n`);
      if (
        event.indexingStatus === "completed" ||
        event.indexingStatus === "partial" ||
        event.indexingStatus === "failed"
      ) {
        close();
      }
    } catch {
      close();
    }
  }

  response.once("close", cleanup);
  request.once("aborted", cleanup);
  const result = await openRepositoryIndexingEvents(
    request.params.repositoryId,
    send,
    abort.signal,
  );

  if (closed) {
    return;
  }

  if (!result.ok) {
    cleanup();
    response.off("close", cleanup);
    request.off("aborted", cleanup);
    response.status(result.statusCode).json({ message: result.message });

    return;
  }

  unsubscribe = result.unsubscribe;
  if (closed) {
    unsubscribe();
  }
}

import { EventEmitter } from "node:events";

import { normalizeRepositoryId } from "./helper";

import type { RepositoryIndexingEvent, RepositoryIndexingState } from "./types";

const emitter = new EventEmitter();

emitter.setMaxListeners(0);
let revision = 0;

export function repositoryIndexingEvent(
  repositoryId: string,
  state: Partial<RepositoryIndexingState>,
): RepositoryIndexingEvent {
  return {
    repositoryId,
    indexingStatus: state.indexingStatus ?? "pending",
    indexingStage: state.indexingStage ?? "pending",
    indexingProgress: state.indexingProgress ?? 0,
    indexingError: state.indexingError ?? null,
  };
}

export function publishRepositoryIndexingState(
  repositoryId: string,
  state: Partial<RepositoryIndexingState>,
): void {
  const id = normalizeRepositoryId(repositoryId);

  if (!id) {
    return;
  }

  emitter.emit(id, { event: repositoryIndexingEvent(id, state), revision: ++revision });
}

export function subscribeRepositoryIndexing(
  repositoryId: string,
  listener: (notification: { event: RepositoryIndexingEvent; revision: number }) => void,
): () => void {
  const id = normalizeRepositoryId(repositoryId);

  if (!id) {
    return () => {};
  }

  const safeListener = (notification: { event: RepositoryIndexingEvent; revision: number }) => {
    try {
      listener({ event: { ...notification.event }, revision: notification.revision });
    } catch {
      console.error("Repository indexing event listener failed.", { repositoryId: id });
    }
  };

  emitter.on(id, safeListener);

  return () => {
    emitter.off(id, safeListener);
  };
}

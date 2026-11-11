import { executeRepositoryEmbeddings } from "../rag/execution/embedding-orchestration";
import { prepareRepositoryEmbeddings } from "../rag/embeddings/preparation";
import { processRepositoryFiles } from "../rag/files/processing";
import { DEFAULT_INDEXING_BUDGET, prepareRepositoryFiles } from "../rag/files/selection";
import {
  claimRepositoryIndexing,
  persistRepositoryChunks,
  updateRepositoryIndexing,
} from "./store";

import { indexingStageProgress, messages } from "./constants";

import type { RepositoryTreeEntry } from "../github";
import type {
  RepositoryIndexingDependencies,
  RepositoryIndexingStage,
  RepositoryIndexingState,
} from "./types";

export function createRepositoryIndexingService(
  overrides: Partial<RepositoryIndexingDependencies> = {},
) {
  const dependencies = {
    claimRepositoryIndexing,
    updateRepositoryIndexing,
    prepareRepositoryFiles,
    processRepositoryFiles,
    prepareRepositoryEmbeddings,
    executeRepositoryEmbeddings,
    persistRepositoryChunks,
    budget: DEFAULT_INDEXING_BUDGET,
    ...overrides,
  };

  return async function startRepositoryIndexing(
    repositoryId: string,
    owner: string,
    repository: string,
    entries: RepositoryTreeEntry[],
  ): Promise<void> {
    try {
      const claim = await dependencies.claimRepositoryIndexing(repositoryId);

      if (!claim.ok || !claim.claimed) {
        return;
      }
    } catch {
      console.error("Failed to claim repository indexing.", { repositoryId });

      return;
    }

    let progress: number = indexingStageProgress.preparing_files;

    async function advance(
      stage: Exclude<RepositoryIndexingStage, "pending" | "failed" | "completed" | "partial">,
    ): Promise<void> {
      progress = indexingStageProgress[stage];
      if (
        !(await dependencies.updateRepositoryIndexing(repositoryId, {
          indexingStatus: "indexing",
          indexingStage: stage,
          indexingProgress: progress,
          indexingError: null,
        }))
      ) {
        throw new Error(messages.indexingPersistence);
      }
    }

    async function terminal(
      status: "completed" | "partial" | "failed",
      error: string | null,
    ): Promise<void> {
      const state: RepositoryIndexingState = {
        indexingStatus: status,
        indexingStage: status,
        indexingProgress: status === "failed" ? progress : indexingStageProgress[status],
        indexingError: error,
      };

      if (!(await dependencies.updateRepositoryIndexing(repositoryId, state))) {
        console.error("Failed to persist repository indexing status.", {
          repositoryId,
          indexingStage: status,
        });
      }
    }

    try {
      const selection = dependencies.prepareRepositoryFiles(entries, dependencies.budget);

      if (selection.selectedFiles.length === 0) {
        if (selection.deferredFiles?.length > 0) {
          await terminal("failed", messages.indexingNoChunks);
        } else {
          await terminal("completed", null);
        }

        return;
      }

      await advance("processing_files");
      const processing = await dependencies.processRepositoryFiles(
        owner,
        repository,
        selection.selectedFiles,
        {
          maxFileSizeBytes: dependencies.budget.maxFileSizeBytes,
          maxTotalSizeBytes: dependencies.budget.maxTotalSizeBytes,
        },
      );

      await advance("preparing_embeddings");
      if (processing.processedFiles.length === 0) {
        await terminal("failed", messages.indexingNoChunks);

        return;
      }

      const preparation = dependencies.prepareRepositoryEmbeddings(processing.processedFiles);

      if (preparation.batches.length === 0) {
        await terminal("failed", messages.indexingNoChunks);

        return;
      }

      await advance("generating_embeddings");
      const execution = await dependencies.executeRepositoryEmbeddings(preparation);

      await advance("persisting_chunks");
      if (execution.embeddings.length === 0) {
        await terminal("failed", messages.indexingNoChunks);

        return;
      }

      const persistence = await dependencies.persistRepositoryChunks(
        repositoryId,
        execution.embeddings,
      );
      const persisted = persistence.data.persistedChunks.length;

      if (persisted === 0) {
        await terminal("failed", persistence.ok ? messages.indexingNoChunks : persistence.message);

        return;
      }

      const incomplete =
        selection.deferredFiles?.length > 0 ||
        processing.failedFiles?.length > 0 ||
        processing.deferredFiles?.length > 0 ||
        preparation.rejectedInputs?.length > 0 ||
        execution.failedChunks?.length > 0 ||
        execution.rejectedInputs?.length > 0 ||
        !persistence.ok ||
        persistence.data.failedChunks?.length > 0;

      await terminal(
        incomplete ? "partial" : "completed",
        incomplete ? messages.indexingPartial : null,
      );
    } catch {
      console.error("Repository indexing failed.", { repositoryId });
      try {
        await terminal("failed", messages.indexingFailed);
      } catch {
        console.error("Failed to persist repository indexing failure.", { repositoryId });
      }
    }
  };
}

export const startRepositoryIndexing = createRepositoryIndexingService();

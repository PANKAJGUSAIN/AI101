import { randomUUID } from "node:crypto";

import { isRecord } from "../../../utils/validation";
import { failure, isEmbeddingVector } from "../embeddings/generation/embedding";
import { createEmbeddingScheduler } from "./embedding-scheduler";

import type {
  EmbeddingInputSource,
  EmbeddingPreparationResult,
  RejectedEmbeddingSource,
} from "../embeddings/preparation/types";
import type {
  EmbeddingOrchestrationDependencies,
  EmbeddingOrchestrationService,
  EmbeddingRetryFailure,
  FailedRepositoryChunk,
  RepositoryChunkEmbedding,
  RepositoryEmbeddingResult,
  ScheduledEmbeddingBatch,
} from "./types";

let sharedScheduler: NonNullable<EmbeddingOrchestrationDependencies["scheduler"]> | undefined;
const schedulerFactories = new WeakMap<
  object,
  NonNullable<EmbeddingOrchestrationDependencies["scheduler"]>
>();

export function createEmbeddingOrchestrationService(
  dependencies: EmbeddingOrchestrationDependencies = {},
): EmbeddingOrchestrationService {
  let scheduler = dependencies.scheduler;

  function getScheduler(): NonNullable<EmbeddingOrchestrationDependencies["scheduler"]> {
    if (dependencies.scheduler) {
      return dependencies.scheduler;
    }

    if (dependencies.createScheduler) {
      const factory = dependencies.createScheduler;

      if (!scheduler) {
        scheduler = schedulerFactories.get(factory) ?? factory();
        schedulerFactories.set(factory, scheduler);
      }

      return scheduler;
    }

    return (sharedScheduler ??= createEmbeddingScheduler());
  }

  async function executeRepositoryEmbeddings(
    preparation: EmbeddingPreparationResult,
  ): Promise<RepositoryEmbeddingResult> {
    const indexingOperationId = (dependencies.createOperationId ?? randomUUID)();

    if (typeof indexingOperationId !== "string" || indexingOperationId.trim().length === 0) {
      throw new TypeError("Indexing operation ID must be a nonempty string.");
    }

    return new Promise((resolve, reject) => {
      let unsubscribe: (() => void) | undefined;
      let settled = false;
      const expected = new Map<string, number[]>();
      const seenIndexes = new Set<number>();
      const terminal = new Set<string>();
      const embeddings: RepositoryChunkEmbedding[] = [];
      const failedChunks: FailedRepositoryChunk[] = [];
      let sources = new Map<number, EmbeddingInputSource>();
      let rejectedInputs: RejectedEmbeddingSource[] = [];

      function cleanup(): void {
        if (!unsubscribe) {
          return;
        }

        const remove = unsubscribe;

        unsubscribe = undefined;
        remove();
      }

      function abort(error: unknown): void {
        if (settled) {
          return;
        }

        settled = true;
        try {
          cleanup();
        } catch {
          /* Keep the original failure when cleanup also fails. */
        }

        reject(error);
      }

      function unexpected(): Error {
        return new Error("Repository embedding orchestration failed unexpectedly.");
      }

      function finish(): void {
        if (settled) {
          return;
        }

        settled = true;
        try {
          cleanup();
        } catch {
          reject(unexpected());

          return;
        }

        resolve({
          indexingOperationId,
          embeddings: embeddings.sort((left, right) => left.inputIndex - right.inputIndex),
          failedChunks: failedChunks.sort((left, right) => left.inputIndex - right.inputIndex),
          rejectedInputs: rejectedInputs.sort((left, right) => left.inputIndex - right.inputIndex),
        });
      }

      function failed(
        indexes: number[],
        failure: EmbeddingRetryFailure,
        stopReason?: ScheduledEmbeddingBatch["stopReason"],
      ): void {
        for (const inputIndex of indexes) {
          const source = sources.get(inputIndex);

          if (!source) {
            throw unexpected();
          }

          failedChunks.push({
            inputIndex,
            ...source,
            failure: { ...failure },
            ...(stopReason ? { stopReason } : {}),
          });
        }
      }

      function onEvent(event: ScheduledEmbeddingBatch): void {
        try {
          if (
            settled ||
            !expected.has(event.batchId) ||
            terminal.has(event.batchId) ||
            (event.status !== "completed" && event.status !== "failed")
          ) {
            return;
          }

          const indexes = expected.get(event.batchId);

          if (!indexes) {
            throw unexpected();
          }

          terminal.add(event.batchId);
          if (event.status === "failed") {
            const result = event.result;
            const terminalFailure = isFailure(event.failure)
              ? event.failure
              : isFailure(result)
                ? result
                : undefined;

            if (!terminalFailure) {
              failed(indexes, failure("invalid_response", 502), event.stopReason);
            } else {
              failed(indexes, terminalFailure, event.stopReason);
            }
          } else {
            const vectors = validateResult(event.result, indexes);

            if (!vectors) {
              failed(indexes, failure("invalid_response", 502), event.stopReason);
            } else {
              for (const [inputIndex, embedding] of vectors) {
                const source = sources.get(inputIndex);

                if (!source) {
                  throw unexpected();
                }

                embeddings.push({ inputIndex, ...source, embedding });
              }
            }
          }

          if (terminal.size === expected.size) {
            finish();
          }
        } catch {
          abort(unexpected());
        }
      }

      try {
        if (
          !isRecord(preparation) ||
          !Array.isArray(preparation.batches) ||
          !(preparation.inputToChunk instanceof Map) ||
          !Array.isArray(preparation.rejectedInputs)
        ) {
          throw unexpected();
        }

        sources = new Map(preparation.inputToChunk);
        rejectedInputs = preparation.rejectedInputs.map((input) => ({ ...input }));
        for (const [batchIndex, batch] of preparation.batches.entries()) {
          if (!isRecord(batch) || !Array.isArray(batch.inputs) || batch.inputs.length === 0) {
            throw unexpected();
          }

          const indexes: number[] = [];

          for (const input of batch.inputs) {
            if (
              !isRecord(input) ||
              typeof input.inputIndex !== "number" ||
              !Number.isSafeInteger(input.inputIndex) ||
              input.inputIndex < 0 ||
              seenIndexes.has(input.inputIndex)
            ) {
              throw unexpected();
            }

            const source = sources.get(input.inputIndex);

            if (!isRecord(source) || !source.file || !source.chunk) {
              throw unexpected();
            }

            seenIndexes.add(input.inputIndex);
            indexes.push(input.inputIndex);
          }

          expected.set(`${indexingOperationId}:${batchIndex}`, indexes);
        }

        if (expected.size === 0) {
          finish();

          return;
        }

        const scheduler = getScheduler();

        unsubscribe = scheduler.subscribe(onEvent);
        for (const [batchIndex, batch] of preparation.batches.entries()) {
          scheduler.enqueue(`${indexingOperationId}:${batchIndex}`, batch);
        }

        if (!settled) {
          scheduler.start();
        }
      } catch (error) {
        abort(error);
      }
    });
  }

  return { executeRepositoryEmbeddings };
}

const defaultService = createEmbeddingOrchestrationService();

export function executeRepositoryEmbeddings(
  preparation: EmbeddingPreparationResult,
  dependencies?: EmbeddingOrchestrationDependencies,
): Promise<RepositoryEmbeddingResult> {
  return (
    dependencies ? createEmbeddingOrchestrationService(dependencies) : defaultService
  ).executeRepositoryEmbeddings(preparation);
}

function isFailure(value: unknown): value is EmbeddingRetryFailure {
  return isRecord(value) && value.ok === false && typeof value.reason === "string";
}

function validateResult(result: unknown, indexes: number[]): Map<number, number[]> | undefined {
  if (
    !isRecord(result) ||
    result.ok !== true ||
    !isRecord(result.data) ||
    !Array.isArray(result.data.embeddings) ||
    result.data.embeddings.length !== indexes.length
  ) {
    return undefined;
  }

  const expected = new Set(indexes);
  const vectors = new Map<number, number[]>();

  for (const item of result.data.embeddings) {
    if (
      !isRecord(item) ||
      typeof item.inputIndex !== "number" ||
      !Number.isSafeInteger(item.inputIndex) ||
      !expected.has(item.inputIndex) ||
      vectors.has(item.inputIndex) ||
      !isEmbeddingVector(item.embedding)
    ) {
      return undefined;
    }

    vectors.set(item.inputIndex, [...item.embedding]);
  }

  return vectors.size === indexes.length ? vectors : undefined;
}

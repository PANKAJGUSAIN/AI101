import { executeBatchEmbedding } from "./embedding-execution";
import { createEmbeddingRetryPolicy } from "./retry-policy";

import type { EmbeddingBatch } from "../embeddings";
import type {
  BatchEmbeddingExecutionResult,
  EmbeddingRetryFailure,
  EmbeddingScheduler,
  EmbeddingSchedulerListener,
  EmbeddingSchedulerOptions,
  ScheduledEmbeddingBatch,
} from "./types";

interface Entry {
  state: ScheduledEmbeddingBatch;
  eligibleAt: number;
  pendingProviderRetry: boolean;
}

const MAX_TIMER_DELAY = 2_147_483_647;
const MAX_TIMESTAMP = Number.MAX_SAFE_INTEGER;

export function createEmbeddingScheduler(
  options: EmbeddingSchedulerOptions = {},
): EmbeddingScheduler {
  const execution = options.executionService ?? { executeBatchEmbedding };
  const policy = options.retryPolicy ?? createEmbeddingRetryPolicy();
  const clock = options.clock ?? Date.now;
  const setTimer =
    options.setTimer ?? ((callback: () => void, delay: number) => setTimeout(callback, delay));
  const clearTimer =
    options.clearTimer ??
    ((timer: unknown) => clearTimeout(timer as ReturnType<typeof setTimeout>));
  const entries = new Map<string, Entry>();
  const listeners = new Map<symbol, EmbeddingSchedulerListener>();
  const notifications: {
    event: ScheduledEmbeddingBatch;
    listeners: [symbol, EmbeddingSchedulerListener][];
  }[] = [];
  let started = false;
  let running = false;
  let notifying = false;
  let timer: { handle: unknown; at: number } | undefined;

  function now(): number {
    const timestamp = clock();

    if (!Number.isSafeInteger(timestamp) || timestamp < 0) {
      throw new TypeError("Embedding scheduler clock must return a nonnegative safe integer.");
    }

    return timestamp;
  }

  function enqueue(batchId: string, batch: EmbeddingBatch): ScheduledEmbeddingBatch {
    if (typeof batchId !== "string" || batchId.trim().length === 0) {
      throw new TypeError("Embedding scheduler batch ID must be a nonempty string.");
    }

    if (entries.has(batchId)) {
      throw new Error("Embedding scheduler batch ID already exists.");
    }

    const timestamp = now();
    const entry: Entry = {
      state: {
        batchId,
        batch: cloneBatch(batch),
        status: "pending",
        retriesUsed: 0,
        nextAttemptAt: timestamp,
      },
      eligibleAt: timestamp,
      pendingProviderRetry: false,
    };

    entries.set(batchId, entry);
    notify(entry);
    if (started) {
      pump();
    }

    return snapshot(entry);
  }

  function getBatch(batchId: string): ScheduledEmbeddingBatch | undefined {
    const entry = entries.get(batchId);

    return entry ? snapshot(entry) : undefined;
  }

  function getBatches(): ScheduledEmbeddingBatch[] {
    return [...entries.values()].map(snapshot);
  }

  function subscribe(listener: EmbeddingSchedulerListener): () => void {
    if (typeof listener !== "function") {
      throw new TypeError("Embedding scheduler listener must be a function.");
    }

    const id = Symbol();

    listeners.set(id, listener);

    return () => {
      listeners.delete(id);
    };
  }

  function notify(entry: Entry): void {
    if (listeners.size === 0) {
      return;
    }

    notifications.push({ event: snapshot(entry), listeners: [...listeners] });
    if (notifying) {
      return;
    }

    notifying = true;
    try {
      for (let index = 0; index < notifications.length; index++) {
        const notification = notifications[index];

        for (const [id, listener] of notification.listeners) {
          if (!listeners.has(id)) {
            continue;
          }

          try {
            void Promise.resolve(listener(cloneSnapshot(notification.event))).catch(
              listenerFailure,
            );
          } catch {
            listenerFailure();
          }
        }
      }
    } finally {
      notifications.length = 0;
      notifying = false;
    }
  }

  function listenerFailure(): void {
    console.error("Embedding scheduler listener failed.");
  }

  function start(): void {
    if (started) {
      return;
    }

    started = true;
    pump();
  }

  function stop(): void {
    started = false;
    clearWakeup();
  }

  function pump(): void {
    if (!started || running) {
      return;
    }

    const timestamp = now();

    for (const entry of entries.values()) {
      if (
        (entry.state.status === "pending" || entry.state.status === "deferred") &&
        entry.eligibleAt <= timestamp
      ) {
        clearWakeup();
        running = true;
        entry.state.status = "running";
        entry.state.nextAttemptAt = undefined;
        notify(entry);
        void run(entry);

        return;
      }
    }

    schedule(timestamp);
  }

  async function run(entry: Entry): Promise<void> {
    try {
      let result: BatchEmbeddingExecutionResult;

      try {
        result = await execution.executeBatchEmbedding(cloneBatch(entry.state.batch));
      } catch {
        failUnexpected(entry);

        return;
      }

      if (entry.pendingProviderRetry && isProviderResult(result)) {
        entry.state.retriesUsed++;
        entry.pendingProviderRetry = false;
      }

      if (result.ok) {
        entry.state.status = "completed";
        entry.state.result = cloneResult(result);
        entry.state.failure = undefined;
        entry.state.stopReason = undefined;
        entry.pendingProviderRetry = false;
        notify(entry);

        return;
      }

      const decision = policy.decide(result, entry.state.retriesUsed);

      if (decision.action === "retry") {
        entry.pendingProviderRetry = true;
        defer(entry, decision.delayMs, decision.failure);
      } else if (decision.action === "defer") {
        defer(entry, decision.retryAfterMs, decision.failure);
      } else {
        entry.pendingProviderRetry = false;
        entry.state.status = "failed";
        entry.state.failure = cloneFailure(decision.failure);
        entry.state.result = cloneResult(decision.failure);
        entry.state.stopReason = decision.reason;
        notify(entry);
      }
    } catch {
      failUnexpected(entry);
    } finally {
      running = false;
      if (started) {
        pump();
      }
    }
  }

  function failUnexpected(entry: Entry): void {
    const failure: EmbeddingRetryFailure = {
      ok: false,
      reason: "network_error",
      statusCode: 502,
      message: "Embedding execution failed unexpectedly.",
    };

    entry.pendingProviderRetry = false;
    entry.state.status = "failed";
    entry.state.failure = failure;
    entry.state.result = cloneResult(failure);
    entry.state.stopReason = "unexpected_error";
    notify(entry);
  }

  function defer(entry: Entry, delay: number, failure: EmbeddingRetryFailure): void {
    if (!Number.isSafeInteger(delay) || delay < 0) {
      throw new TypeError("Embedding scheduler retry delay must be a nonnegative safe integer.");
    }

    const timestamp = now();

    if (delay > MAX_TIMESTAMP - timestamp || (delay === 0 && timestamp === MAX_TIMESTAMP)) {
      entry.pendingProviderRetry = false;
      entry.state.status = "failed";
      entry.state.nextAttemptAt = undefined;
      entry.state.failure = cloneFailure(failure);
      entry.state.result = cloneResult(failure);
      entry.state.stopReason = "scheduling_overflow";
      notify(entry);

      return;
    }

    const next = timestamp + delay;

    entry.state.status = "deferred";
    entry.state.nextAttemptAt = next;
    entry.state.failure = cloneFailure(failure);
    entry.state.result = undefined;
    entry.state.stopReason = undefined;
    // Zero-delay rejections must not spin synchronously; the public deadline remains exact.
    entry.eligibleAt = delay === 0 && timestamp < MAX_TIMESTAMP ? timestamp + 1 : next;
    notify(entry);
  }

  function schedule(timestamp: number): void {
    let earliest: number | undefined;

    for (const entry of entries.values()) {
      if (
        (entry.state.status === "pending" || entry.state.status === "deferred") &&
        (earliest === undefined || entry.eligibleAt < earliest)
      ) {
        earliest = entry.eligibleAt;
      }
    }

    if (earliest === undefined) {
      clearWakeup();

      return;
    }

    if (timer?.at === earliest) {
      return;
    }

    clearWakeup();
    const wakeup = { handle: undefined as unknown, at: earliest };

    timer = wakeup;
    const delay = Math.max(1, Math.min(MAX_TIMER_DELAY, earliest - timestamp));

    wakeup.handle = setTimer(() => {
      if (timer !== wakeup) {
        return;
      }

      timer = undefined;
      pump();
    }, delay);
  }

  function clearWakeup(): void {
    if (!timer) {
      return;
    }

    const active = timer;

    timer = undefined;
    clearTimer(active.handle);
  }

  return { enqueue, getBatch, getBatches, subscribe, start, stop };
}

function isProviderResult(result: BatchEmbeddingExecutionResult): boolean {
  return (
    result.ok ||
    (result.reason !== "temporarily_unavailable" &&
      result.reason !== "permanently_exceeds_capacity" &&
      result.reason !== "invalid_input" &&
      result.reason !== "configuration_error")
  );
}

function cloneBatch(batch: EmbeddingBatch): EmbeddingBatch {
  return {
    inputs: batch.inputs.map((input) => ({ ...input })),
    totalEstimatedTokens: batch.totalEstimatedTokens,
  };
}

function cloneFailure(failure: EmbeddingRetryFailure): EmbeddingRetryFailure {
  return { ...failure };
}

function cloneResult(result: BatchEmbeddingExecutionResult): BatchEmbeddingExecutionResult {
  if (!result.ok) {
    return cloneFailure(result);
  }

  return {
    ok: true,
    data: {
      embeddings: result.data.embeddings.map((item) => ({
        inputIndex: item.inputIndex,
        embedding: [...item.embedding],
      })),
    },
  };
}

function snapshot(entry: Entry): ScheduledEmbeddingBatch {
  return cloneSnapshot(entry.state);
}

function cloneSnapshot(state: ScheduledEmbeddingBatch): ScheduledEmbeddingBatch {
  return {
    ...state,
    batch: cloneBatch(state.batch),
    ...(state.result ? { result: cloneResult(state.result) } : {}),
    ...(state.failure ? { failure: cloneFailure(state.failure) } : {}),
  };
}

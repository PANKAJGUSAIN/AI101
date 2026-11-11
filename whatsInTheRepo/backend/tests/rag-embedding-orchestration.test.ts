import assert from "node:assert/strict";
import { test } from "node:test";

import {
  createEmbeddingOrchestrationService,
  createEmbeddingRetryPolicy,
  createEmbeddingScheduler,
  executeRepositoryEmbeddings,
  prepareRepositoryEmbeddings,
} from "../src/services/rag";
import { GEMINI_EMBEDDING } from "../src/services/rag/embeddings/generation/constants";

import type {
  BatchEmbeddingExecutionResult,
  EmbeddingBatch,
  EmbeddingPreparationResult,
  EmbeddingSchedulerListener,
  FileProcessingSuccess,
  ScheduledEmbeddingBatch,
} from "../src/services/rag";

function preparation(
  texts: string[],
  path = "synthetic.ts",
  maxInputsPerBatch = 2,
): EmbeddingPreparationResult {
  const file: FileProcessingSuccess = {
    ok: true,
    file: { entry: { path, sha: path, type: "blob" }, score: 1, reasons: [path] },
    sizeBytes: 10,
    strategy: "text",
    embeddingInputs: texts,
    chunks: texts.map((content, chunkIndex) => ({
      filePath: path,
      language: "typescript",
      content,
      chunkIndex,
      startLine: chunkIndex + 1,
      endLine: chunkIndex + 1,
      sizeBytes: content.length,
    })),
  };

  return prepareRepositoryEmbeddings([file], {
    maxTokensPerInput: 100,
    maxTokensPerBatch: 100,
    maxInputsPerBatch,
  });
}

function success(indexes: number[]): BatchEmbeddingExecutionResult {
  return {
    ok: true,
    data: {
      embeddings: indexes.map((inputIndex) => ({ inputIndex, embedding: vector(inputIndex + 1) })),
    },
  };
}

function vector(value = 1): number[] {
  return [value, ...Array<number>(GEMINI_EMBEDDING.dimensions - 1).fill(0)];
}

const failure = {
  ok: false,
  reason: "network_error",
  statusCode: 502,
  message: "safe provider failure",
} as const;

function fakeScheduler() {
  const listeners = new Set<EmbeddingSchedulerListener>();
  const batches = new Map<string, EmbeddingBatch>();
  const calls: string[] = [];
  let starts = 0;
  let stops = 0;
  let removals = 0;
  const scheduler = {
    enqueue(batchId: string, batch: EmbeddingBatch): ScheduledEmbeddingBatch {
      calls.push(`enqueue:${batchId}`);
      batches.set(batchId, batch);

      return { batchId, batch, status: "pending", retriesUsed: 0 };
    },
    subscribe(listener: EmbeddingSchedulerListener) {
      calls.push("subscribe");
      listeners.add(listener);

      return () => {
        removals++;
        listeners.delete(listener);
      };
    },
    start() {
      calls.push("start");
      starts++;
    },
    stop() {
      stops++;
    },
  };

  function emit(
    batchId: string,
    status: ScheduledEmbeddingBatch["status"],
    result?: BatchEmbeddingExecutionResult,
    details?: ScheduledEmbeddingBatch["failure"],
    stopReason?: ScheduledEmbeddingBatch["stopReason"],
  ) {
    const batch = batches.get(batchId);

    if (!batch) {
      throw new Error(`Unknown fake batch ${batchId}`);
    }

    const event: ScheduledEmbeddingBatch = {
      batchId,
      batch,
      status,
      retriesUsed: 0,
      result,
      failure: details,
      stopReason,
    };

    for (const listener of listeners) {
      listener(event);
    }
  }

  return {
    scheduler,
    batches,
    calls,
    listeners,
    emit,
    get starts() {
      return starts;
    },
    get stops() {
      return stops;
    },
    get removals() {
      return removals;
    },
  };
}

async function settle(): Promise<void> {
  for (let index = 0; index < 8; index++) {
    await Promise.resolve();
  }
}

test("subscribes before enqueueing, generates operation IDs and maps successful vectors to original sources", async () => {
  const fake = fakeScheduler();
  const input = preparation(["a", "b", "c"], "synthetic.ts", 2);
  const pending = executeRepositoryEmbeddings(input, {
    scheduler: fake.scheduler,
    createOperationId: () => "operation",
  });

  assert.deepEqual(fake.calls, [
    "subscribe",
    "enqueue:operation:0",
    "enqueue:operation:1",
    "start",
  ]);
  assert.equal(fake.starts, 1);
  let settled = false;

  void pending.then(() => {
    settled = true;
  });
  fake.emit("operation:0", "pending");
  fake.emit("operation:0", "running");
  fake.emit("operation:0", "deferred", {
    ok: false,
    reason: "temporarily_unavailable",
    retryAfterMs: 10,
  });
  await settle();
  assert.equal(settled, false);
  fake.emit("operation:1", "completed", success([2]));
  await settle();
  assert.equal(settled, false);
  fake.emit("operation:0", "completed", success([1, 0]));
  const result = await pending;

  assert.equal(result.indexingOperationId, "operation");
  assert.deepEqual(
    result.embeddings.map((item) => item.inputIndex),
    [0, 1, 2],
  );
  assert.deepEqual(
    result.embeddings.map((item) => item.embedding),
    [vector(1), vector(2), vector(3)],
  );
  for (const item of result.embeddings) {
    assert.strictEqual(item.file, input.inputToChunk.get(item.inputIndex)?.file);
    assert.strictEqual(item.chunk, input.inputToChunk.get(item.inputIndex)?.chunk);
  }

  assert.deepEqual(result.failedChunks, []);
  assert.deepEqual(result.rejectedInputs, []);
  assert.equal(fake.removals, 1);
  assert.equal(fake.stops, 0);
});

test("preserves partial failures and preparation rejections separately in global index order", async () => {
  const fake = fakeScheduler();
  const input = preparation(["", "a", "b", "c", "d"], "synthetic.ts", 2);
  const pending = executeRepositoryEmbeddings(input, {
    scheduler: fake.scheduler,
    createOperationId: () => "partial",
  });

  fake.emit("partial:1", "completed", success([4, 3]));
  fake.emit("partial:0", "failed", failure, failure, "exhausted");
  const result = await pending;

  assert.deepEqual(
    result.embeddings.map((item) => item.inputIndex),
    [3, 4],
  );
  assert.deepEqual(
    result.failedChunks.map((item) => item.inputIndex),
    [1, 2],
  );
  assert.deepEqual(
    result.failedChunks.map((item) => item.failure),
    [failure, failure],
  );
  assert.deepEqual(
    result.failedChunks.map((item) => item.stopReason),
    ["exhausted", "exhausted"],
  );
  assert.deepEqual(result.rejectedInputs, input.rejectedInputs);
  assert.strictEqual(result.failedChunks[0].chunk, input.inputToChunk.get(1)?.chunk);
  assert.equal(fake.removals, 1);
});

test("rejects malformed completed mappings and vectors atomically, including missing, duplicate and unexpected indexes", async () => {
  const invalid: unknown[] = [
    undefined,
    null,
    { ok: true },
    { ok: true, data: {} },
    { ok: true, data: { embeddings: [] } },
    success([0]),
    success([0, 0]),
    success([0, 9]),
    success([9, 1]),
    {
      ok: true,
      data: {
        embeddings: [
          { inputIndex: 0, embedding: vector() },
          { inputIndex: 1, embedding: [] },
        ],
      },
    },
    {
      ok: true,
      data: {
        embeddings: [
          { inputIndex: 0, embedding: vector() },
          { inputIndex: 1, embedding: vector().slice(1) },
        ],
      },
    },
    {
      ok: true,
      data: {
        embeddings: [
          { inputIndex: 0, embedding: vector() },
          { inputIndex: 1, embedding: [...vector(), 0] },
        ],
      },
    },
    {
      ok: true,
      data: {
        embeddings: [
          { inputIndex: 0, embedding: vector() },
          { inputIndex: 1, embedding: vector(NaN) },
        ],
      },
    },
    {
      ok: true,
      data: {
        embeddings: [
          { inputIndex: 0, embedding: vector() },
          { inputIndex: 1, embedding: vector(Infinity) },
        ],
      },
    },
    {
      ok: true,
      data: {
        embeddings: [
          { inputIndex: 0, embedding: vector() },
          { inputIndex: 1, embedding: vector(0) },
        ],
      },
    },
  ];

  for (const value of invalid) {
    const fake = fakeScheduler();
    const input = preparation(["a", "b", "c"], "synthetic.ts", 2);
    const pending = executeRepositoryEmbeddings(input, {
      scheduler: fake.scheduler,
      createOperationId: () => "invalid",
    });

    Reflect.apply(fake.emit, undefined, ["invalid:0", "completed", value]);
    fake.emit("invalid:1", "completed", success([2]));
    const result = await pending;

    assert.deepEqual(
      result.embeddings.map((item) => item.inputIndex),
      [2],
    );
    assert.deepEqual(
      result.failedChunks.map((item) => item.inputIndex),
      [0, 1],
    );
    for (const item of result.failedChunks) {
      assert.equal(item.failure.reason, "invalid_response");
      assert.equal(item.failure.statusCode, 502);
    }

    assert.equal(fake.removals, 1);
  }
});

test("ignores duplicate terminal events and events from other operations", async () => {
  const fake = fakeScheduler();
  const input = preparation(["a", "b", "c"]);
  const pending = executeRepositoryEmbeddings(input, {
    scheduler: fake.scheduler,
    createOperationId: () => "mine",
  });

  fake.emit("mine:0", "completed", success([0, 1]));
  fake.emit("mine:0", "failed", failure, failure, "exhausted");
  fake.emit("mine:0", "completed", success([1, 0]));
  fake.scheduler.enqueue("other:0", input.batches[0]);
  fake.emit("other:0", "completed", success([0, 1]));
  fake.emit("mine:1", "completed", success([2]));
  const result = await pending;

  assert.deepEqual(
    result.embeddings.map((item) => item.inputIndex),
    [0, 1, 2],
  );
  assert.deepEqual(result.failedChunks, []);
  assert.equal(fake.removals, 1);
});

test("shares a lazily created scheduler and delegates idempotent start to it for each operation", async (t) => {
  const fake = fakeScheduler();
  const createScheduler = t.mock.fn(() => fake.scheduler);
  let operation = 0;
  const service = createEmbeddingOrchestrationService({
    createScheduler,
    createOperationId: () => `same${++operation}`,
  });
  const first = service.executeRepositoryEmbeddings(preparation(["a"], "first.ts"));
  const second = service.executeRepositoryEmbeddings(preparation(["b"], "second.ts"));

  assert.equal(createScheduler.mock.callCount(), 1);
  assert.equal(fake.starts, 2);
  assert.equal(fake.listeners.size, 2);
  assert.deepEqual(fake.calls, [
    "subscribe",
    "enqueue:same1:0",
    "start",
    "subscribe",
    "enqueue:same2:0",
    "start",
  ]);
  fake.emit("same1:0", "completed", success([0]));
  fake.emit("same2:0", "completed", success([0]));
  const results = await Promise.all([first, second]);

  assert.equal(results.length, 2);
  assert.equal(fake.removals, 2);
  assert.equal(fake.stops, 0);
});

test("isolates concurrent operations with distinct IDs and ignores unrelated scheduler events", async () => {
  const fake = fakeScheduler();
  let next = 0;
  const service = createEmbeddingOrchestrationService({
    scheduler: fake.scheduler,
    createOperationId: () => `op${++next}`,
  });
  const first = service.executeRepositoryEmbeddings(preparation(["a"], "first.ts"));
  const second = service.executeRepositoryEmbeddings(preparation(["b"], "second.ts"));

  fake.scheduler.enqueue("unrelated:0", preparation(["x"]).batches[0]);
  fake.emit("unrelated:0", "completed", success([0]));
  fake.emit("op2:0", "completed", success([0]));
  const secondResult = await second;

  assert.equal(secondResult.indexingOperationId, "op2");
  assert.equal(secondResult.embeddings[0].file.entry.path, "second.ts");
  assert.equal(fake.removals, 1);
  fake.emit("op1:0", "completed", success([0]));
  const firstResult = await first;

  assert.equal(firstResult.indexingOperationId, "op1");
  assert.equal(firstResult.embeddings[0].file.entry.path, "first.ts");
  assert.equal(fake.removals, 2);
  assert.equal(fake.starts, 2);
  assert.equal(fake.stops, 0);
});

test("handles empty plans immediately and preserves preparation rejections without initializing a scheduler", async (t) => {
  const createScheduler = t.mock.fn(() => fakeScheduler().scheduler);
  const empty = preparation([]);
  const result = await executeRepositoryEmbeddings(empty, {
    createScheduler,
    createOperationId: () => "empty",
  });

  assert.deepEqual(result, {
    indexingOperationId: "empty",
    embeddings: [],
    failedChunks: [],
    rejectedInputs: [],
  });
  const rejected = preparation(["", "a"], "synthetic.ts");
  const onlyRejected = { ...rejected, batches: [] };
  const withRejections = await executeRepositoryEmbeddings(onlyRejected, {
    createScheduler,
    createOperationId: () => "rejected",
  });

  assert.deepEqual(withRejections.rejectedInputs, rejected.rejectedInputs);
  assert.equal(createScheduler.mock.callCount(), 0);
});

test("unsubscribes and rejects on enqueue failures and listener errors without stopping the shared scheduler", async () => {
  const fake = fakeScheduler();
  const scheduler = {
    ...fake.scheduler,
    enqueue: (id: string, batch: EmbeddingBatch) => {
      if (id.endsWith(":1")) {
        throw new Error("enqueue failed");
      }

      return fake.scheduler.enqueue(id, batch);
    },
  };

  await assert.rejects(
    executeRepositoryEmbeddings(preparation(["a", "b", "c"]), {
      scheduler,
      createOperationId: () => "enqueue",
    }),
    /enqueue failed/,
  );
  assert.equal(fake.removals, 1);
  assert.equal(fake.stops, 0);

  const listenerFailure = fakeScheduler();
  const input = preparation(["a"]);
  const pending = executeRepositoryEmbeddings(input, {
    scheduler: listenerFailure.scheduler,
    createOperationId: () => "listener",
  });
  const listener = [...listenerFailure.listeners][0];
  const event: ScheduledEmbeddingBatch = {
    batchId: "listener:0",
    batch: input.batches[0],
    status: "completed",
    retriesUsed: 0,
  };

  Object.defineProperty(event, "status", {
    get: () => {
      throw new Error("sensitive");
    },
  });
  listener(event);
  await assert.rejects(pending, /failed unexpectedly/);
  assert.equal(listenerFailure.removals, 1);
  assert.equal(listenerFailure.stops, 0);
});

test("rejects missing source mappings and safely handles terminal events without failure details", async () => {
  const fake = fakeScheduler();
  const missing = preparation(["a"]);

  missing.inputToChunk.clear();
  await assert.rejects(
    executeRepositoryEmbeddings(missing, {
      scheduler: fake.scheduler,
      createOperationId: () => "missing",
    }),
    /failed unexpectedly/,
  );
  assert.equal(fake.calls.length, 0);

  const input = preparation(["a"]);
  const pending = executeRepositoryEmbeddings(input, {
    scheduler: fake.scheduler,
    createOperationId: () => "details",
  });

  fake.emit("details:0", "failed");
  const result = await pending;

  assert.equal(result.failedChunks[0].failure.reason, "invalid_response");
  assert.equal(fake.removals, 1);
});

test("uses randomUUID by default and real scheduler retries without treating deferred events as terminal", async () => {
  let now = 0;
  const timers = new Map<number, { at: number; callback: () => void }>();
  let timerId = 0;
  let attempts = 0;
  const scheduler = createEmbeddingScheduler({
    clock: () => now,
    setTimer: (callback, delay) => {
      const id = ++timerId;

      timers.set(id, { at: now + delay, callback });

      return id;
    },
    clearTimer: (id) => {
      timers.delete(Number(id));
    },
    retryPolicy: createEmbeddingRetryPolicy({
      config: { maxRetries: 1, baseDelayMs: 10, maxDelayMs: 10 },
      random: () => 0.5,
    }),
    executionService: {
      executeBatchEmbedding: async () => (++attempts === 1 ? failure : success([0])),
    },
  });
  const pending = executeRepositoryEmbeddings(preparation(["a"]), { scheduler });
  let settled = false;

  void pending.then(() => {
    settled = true;
  });
  await settle();
  assert.equal(settled, false);
  assert.equal(timers.size, 1);
  now = 5;
  for (const [id, timer] of [...timers]) {
    if (timer.at <= now) {
      timers.delete(id);
      timer.callback();
    }
  }

  await settle();
  const result = await pending;

  assert.match(
    result.indexingOperationId,
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  );
  assert.deepEqual(
    result.embeddings.map((item) => item.inputIndex),
    [0],
  );
  assert.equal(attempts, 2);
});

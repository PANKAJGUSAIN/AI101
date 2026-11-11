import assert from "node:assert/strict";
import { test } from "node:test";

import {
  createEmbeddingExecutionService,
  createEmbeddingRateLimiter,
  createEmbeddingRetryPolicy,
  createEmbeddingScheduler,
} from "../src/services/rag";

import type {
  BatchEmbeddingExecutionResult,
  EmbeddingBatch,
  EmbeddingFailure,
  EmbeddingSchedulerListener,
  EmbeddingSchedulerOptions,
  ScheduledEmbeddingBatch,
} from "../src/services/rag";

function batch(text = "a"): EmbeddingBatch {
  return { inputs: [{ inputIndex: 0, text, estimatedTokens: 1 }], totalEstimatedTokens: 1 };
}

function success(): BatchEmbeddingExecutionResult {
  return { ok: true, data: { embeddings: [{ inputIndex: 0, embedding: [1, 2] }] } };
}

function failure(
  reason: EmbeddingFailure["reason"] = "network_error",
  retryAfterMs?: number,
): EmbeddingFailure {
  return {
    ok: false,
    reason,
    statusCode: 502,
    message: "safe failure",
    ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });

  return { promise, resolve, reject };
}

function fakeClock() {
  let now = 0;
  let nextId = 0;
  const timers = new Map<number, { at: number; callback: () => void }>();
  const history: number[] = [];
  const options = {
    clock: () => now,
    setTimer: (callback: () => void, delay: number) => {
      assert.ok(timers.size === 0);
      const id = ++nextId;

      history.push(delay);
      timers.set(id, { at: now + delay, callback });

      return id;
    },
    clearTimer: (id: unknown) => {
      timers.delete(Number(id));
    },
  };

  return {
    options,
    timers,
    history,
    setNow: (value: number) => {
      now = value;
    },
    now: () => now,
    advance: (value: number) => {
      now += value;
      for (const [id, timer] of [...timers]) {
        if (timer.at <= now) {
          timers.delete(id);
          timer.callback();
        }
      }
    },
  };
}

function setup(
  overrides: Partial<EmbeddingSchedulerOptions> = {},
  executor?: (value: EmbeddingBatch) => Promise<BatchEmbeddingExecutionResult>,
) {
  const time = fakeClock();
  const calls: EmbeddingBatch[] = [];
  const executionService = {
    executeBatchEmbedding: async (value: EmbeddingBatch) => {
      calls.push(value);

      return executor ? executor(value) : success();
    },
  };
  const scheduler = createEmbeddingScheduler({ ...time.options, executionService, ...overrides });

  return { time, calls, scheduler };
}

async function settle(): Promise<void> {
  for (let index = 0; index < 8; index++) {
    await Promise.resolve();
  }
}

test("starts explicitly, executes FIFO, and maintains pending, running and completed states", async () => {
  const gate = deferred<BatchEmbeddingExecutionResult>();
  const { scheduler, calls, time } = setup({}, (value) =>
    value.inputs[0].text === "first" ? gate.promise : Promise.resolve(success()),
  );

  assert.deepEqual(Object.keys(scheduler).sort(), [
    "enqueue",
    "getBatch",
    "getBatches",
    "start",
    "stop",
    "subscribe",
  ]);
  assert.equal(scheduler.enqueue("one", batch("first")).status, "pending");
  scheduler.enqueue("two", batch("second"));
  assert.deepEqual(calls, []);
  scheduler.start();
  scheduler.start();
  assert.equal(scheduler.getBatch("one")?.status, "running");
  assert.deepEqual(
    calls.map((item: EmbeddingBatch) => item.inputs[0].text),
    ["first"],
  );
  gate.resolve(success());
  await settle();
  assert.deepEqual(
    calls.map((item: EmbeddingBatch) => item.inputs[0].text),
    ["first", "second"],
  );
  assert.deepEqual(
    scheduler.getBatches().map((item) => item.status),
    ["completed", "completed"],
  );
  assert.deepEqual(scheduler.getBatch("one")?.result, success());
  assert.equal(time.timers.size, 0);
});

test("allows only one active indexing request and enqueues new work while running", async () => {
  const gate = deferred<BatchEmbeddingExecutionResult>();
  let active = 0;
  let maximum = 0;
  const { scheduler, calls } = setup({}, async (value) => {
    active++;
    maximum = Math.max(maximum, active);
    if (value.inputs[0].text === "first") {
      await gate.promise;
    }

    active--;

    return success();
  });

  scheduler.start();
  scheduler.enqueue("first", batch("first"));
  scheduler.enqueue("second", batch("second"));
  assert.equal(active, 1);
  assert.equal(calls.length, 1);
  gate.resolve(success());
  await settle();
  assert.equal(maximum, 1);
  assert.deepEqual(
    calls.map((item: EmbeddingBatch) => item.inputs[0].text),
    ["first", "second"],
  );
});

test("skips deferred batches and preserves FIFO among eligible work", async () => {
  const { scheduler, calls, time } = setup(
    {
      retryPolicy: {
        decide: () => ({
          action: "defer",
          retryAfterMs: 10,
          failure: { ok: false, reason: "temporarily_unavailable", retryAfterMs: 10 },
        }),
      },
    },
    async (value) =>
      value.inputs[0].text === "first" && callsForFirst()
        ? { ok: false, reason: "temporarily_unavailable", retryAfterMs: 10 }
        : success(),
  );
  let first = true;

  function callsForFirst() {
    const was = first;

    first = false;

    return was;
  }

  scheduler.start();
  scheduler.enqueue("first", batch("first"));
  scheduler.enqueue("second", batch("second"));
  await settle();
  assert.deepEqual(
    calls.map((item) => item.inputs[0].text),
    ["first", "second"],
  );
  assert.equal(scheduler.getBatch("first")?.status, "deferred");
  assert.equal(scheduler.getBatch("first")?.nextAttemptAt, 10);
  time.advance(10);
  await settle();
  assert.deepEqual(
    calls.map((item) => item.inputs[0].text),
    ["first", "second", "first"],
  );
});

test("provider retries consume retries, preserve failure details, and exhaust at configured limit", async () => {
  const { scheduler, calls, time } = setup(
    {
      retryPolicy: createEmbeddingRetryPolicy({
        config: { maxRetries: 2, baseDelayMs: 10, maxDelayMs: 20 },
        random: () => 0.5,
      }),
    },
    async () => failure(),
  );

  scheduler.start();
  scheduler.enqueue("id", batch());
  await settle();
  assert.equal(scheduler.getBatch("id")?.retriesUsed, 0);
  assert.equal(scheduler.getBatch("id")?.nextAttemptAt, 5);
  time.advance(5);
  await settle();
  assert.equal(scheduler.getBatch("id")?.retriesUsed, 1);
  assert.equal(scheduler.getBatch("id")?.nextAttemptAt, 15);
  time.advance(10);
  await settle();
  assert.equal(calls.length, 3);
  assert.deepEqual(scheduler.getBatch("id"), {
    batchId: "id",
    batch: batch(),
    status: "failed",
    retriesUsed: 2,
    nextAttemptAt: undefined,
    failure: failure(),
    result: failure(),
    stopReason: "exhausted",
  });
  assert.equal(time.timers.size, 0);
});

test("local quota deferrals never consume retries, including on a scheduled provider retry", async () => {
  let attempts = 0;
  const { scheduler, calls, time } = setup(
    {
      retryPolicy: createEmbeddingRetryPolicy({
        config: { maxRetries: 1, baseDelayMs: 10, maxDelayMs: 10 },
        random: () => 0.5,
      }),
    },
    async () => {
      attempts++;
      if (attempts === 1) {
        return { ok: false, reason: "temporarily_unavailable", retryAfterMs: 7 };
      }

      if (attempts === 2) {
        return failure();
      }

      if (attempts === 3) {
        return { ok: false, reason: "temporarily_unavailable", retryAfterMs: 8 };
      }

      return success();
    },
  );

  scheduler.start();
  scheduler.enqueue("id", batch());
  await settle();
  assert.equal(scheduler.getBatch("id")?.retriesUsed, 0);
  assert.equal(scheduler.getBatch("id")?.nextAttemptAt, 7);
  time.advance(7);
  await settle();
  assert.equal(scheduler.getBatch("id")?.retriesUsed, 0);
  assert.equal(scheduler.getBatch("id")?.nextAttemptAt, 12);
  time.advance(5);
  await settle();
  assert.equal(scheduler.getBatch("id")?.retriesUsed, 0);
  assert.equal(scheduler.getBatch("id")?.nextAttemptAt, 20);
  time.advance(8);
  await settle();
  assert.equal(calls.length, 4);
  assert.equal(scheduler.getBatch("id")?.retriesUsed, 1);
  assert.equal(scheduler.getBatch("id")?.status, "completed");
});

test("repeated quota deferrals of a pending provider retry do not consume retry capacity or cause early exhaustion", async () => {
  let attempts = 0;
  const policyCalls: number[] = [];
  const policy = createEmbeddingRetryPolicy({
    config: { maxRetries: 1, baseDelayMs: 10, maxDelayMs: 10 },
    random: () => 0.5,
  });
  const { scheduler, time } = setup(
    {
      retryPolicy: {
        decide: (result, retriesUsed) => {
          policyCalls.push(retriesUsed);

          return policy.decide(result, retriesUsed);
        },
      },
    },
    async () => {
      attempts++;
      if (attempts === 1 || attempts >= 5) {
        return failure();
      }

      return { ok: false, reason: "temporarily_unavailable", retryAfterMs: 5 };
    },
  );

  scheduler.start();
  scheduler.enqueue("id", batch());
  await settle();
  assert.equal(scheduler.getBatch("id")?.retriesUsed, 0);
  assert.equal(scheduler.getBatch("id")?.status, "deferred");
  for (let index = 0; index < 3; index++) {
    time.advance(5);
    await settle();
    assert.equal(scheduler.getBatch("id")?.retriesUsed, 0);
    assert.equal(scheduler.getBatch("id")?.status, "deferred");
  }

  time.advance(5);
  await settle();
  assert.equal(attempts, 5);
  assert.deepEqual(policyCalls, [0, 0, 0, 0, 1]);
  assert.equal(scheduler.getBatch("id")?.retriesUsed, 1);
  assert.equal(scheduler.getBatch("id")?.stopReason, "exhausted");
  assert.equal(time.timers.size, 0);
});

test("counts a successful provider retry but not local validation or quota rejections", async () => {
  let attempt = 0;
  const { scheduler, time } = setup(
    {
      retryPolicy: createEmbeddingRetryPolicy({ config: { maxRetries: 1 }, random: () => 0 }),
    },
    async () => (++attempt === 1 ? failure() : success()),
  );

  scheduler.start();
  scheduler.enqueue("id", batch());
  await settle();
  assert.equal(scheduler.getBatch("id")?.retriesUsed, 0);
  time.advance(1);
  await settle();
  assert.equal(scheduler.getBatch("id")?.retriesUsed, 1);
  assert.equal(scheduler.getBatch("id")?.status, "completed");

  let local = 0;
  const second = setup(
    {
      retryPolicy: createEmbeddingRetryPolicy({ config: { maxRetries: 1 }, random: () => 0 }),
    },
    async () => (++local === 1 ? failure() : failure("invalid_input")),
  );

  second.scheduler.start();
  second.scheduler.enqueue("id", batch());
  await settle();
  second.time.advance(1);
  await settle();
  assert.equal(second.scheduler.getBatch("id")?.retriesUsed, 0);
  assert.equal(second.scheduler.getBatch("id")?.stopReason, "non_retryable");
});

test("preserves permanent failures and does not retry", async () => {
  for (const result of [
    failure("authentication_failed"),
    {
      ok: false,
      reason: "permanently_exceeds_capacity",
      constraint: "tokens_per_minute",
      requested: 10,
      limit: 5,
    } as const,
  ]) {
    const { scheduler, calls, time } = setup({}, async () => result);

    scheduler.start();
    scheduler.enqueue("id", batch());
    await settle();
    assert.equal(calls.length, 1);
    assert.equal(scheduler.getBatch("id")?.status, "failed");
    assert.deepEqual(scheduler.getBatch("id")?.failure, result);
    assert.equal(
      scheduler.getBatch("id")?.stopReason,
      result.reason === "authentication_failed" ? "non_retryable" : "permanent_capacity",
    );
    assert.equal(time.timers.size, 0);
  }
});

test("rejects duplicate IDs without affecting existing state or execution", async () => {
  const { scheduler, calls } = setup();

  scheduler.start();
  scheduler.enqueue("id", batch());
  assert.throws(() => scheduler.enqueue("id", batch("other")), /already exists/);
  await settle();
  assert.throws(() => scheduler.enqueue("id", batch()), /already exists/);
  assert.equal(calls.length, 1);
  assert.equal(scheduler.getBatches().length, 1);
  assert.throws(() => scheduler.enqueue("", batch()), /nonempty/);
});

test("recalculates timers for earlier work and handles long delays without early retries", async () => {
  const { scheduler, calls, time } = setup({}, async (value) => {
    if (value.inputs[0].text === "long" && calls.length === 1) {
      return failure("rate_limited", Number.MAX_SAFE_INTEGER - 100);
    }

    return success();
  });

  scheduler.start();
  scheduler.enqueue("long", batch("long"));
  await settle();
  assert.equal(time.history[0], 2_147_483_647);
  assert.equal(scheduler.getBatch("long")?.nextAttemptAt, Number.MAX_SAFE_INTEGER - 100);
  time.advance(2_147_483_647);
  assert.equal(time.timers.size, 1);
  assert.equal(time.history[1], 2_147_483_647);
  scheduler.enqueue("new", batch("new"));
  await settle();
  assert.deepEqual(
    calls.map((value) => value.inputs[0].text),
    ["long", "new"],
  );
  assert.equal(time.timers.size, 1);
  assert.equal(scheduler.getBatch("long")?.status, "deferred");
});

test("replaces a later timer when a new earlier deadline arrives", async () => {
  const { scheduler, time } = setup(
    {
      retryPolicy: {
        decide: (failure) => ({
          action: "retry",
          delayMs: failure.reason === "timeout" ? 20 : 5,
          failure,
        }),
      },
    },
    async (value) =>
      value.inputs[0].text === "later" ? failure("timeout") : failure("network_error"),
  );

  scheduler.start();
  scheduler.enqueue("later", batch("later"));
  await settle();
  assert.equal(time.history[0], 20);
  scheduler.enqueue("earlier", batch("earlier"));
  await settle();
  assert.equal(time.history[1], 5);
  assert.equal(time.timers.size, 1);
});

test("overflow is terminal, preserves original failure details and does not retry early or block later work", async () => {
  const original = failure("rate_limited", Number.MAX_SAFE_INTEGER);
  const { scheduler, time, calls } = setup({}, async (value) =>
    value.inputs[0].text === "overflow" ? original : success(),
  );

  time.setNow(100);
  scheduler.start();
  scheduler.enqueue("id", batch("overflow"));
  scheduler.enqueue("next", batch("next"));
  await settle();
  assert.equal(scheduler.getBatch("id")?.status, "failed");
  assert.equal(scheduler.getBatch("id")?.stopReason, "scheduling_overflow");
  assert.equal(scheduler.getBatch("id")?.nextAttemptAt, undefined);
  assert.deepEqual(scheduler.getBatch("id")?.failure, original);
  assert.deepEqual(scheduler.getBatch("id")?.result, original);
  assert.equal(scheduler.getBatch("id")?.retriesUsed, 0);
  assert.equal(scheduler.getBatch("next")?.status, "completed");
  assert.equal(time.timers.size, 0);
  time.setNow(Number.MAX_SAFE_INTEGER);
  scheduler.stop();
  scheduler.start();
  assert.equal(calls.length, 2);
});

test("quota deadline overflow also becomes terminal with the local failure preserved", async () => {
  const quota = {
    ok: false,
    reason: "temporarily_unavailable",
    retryAfterMs: Number.MAX_SAFE_INTEGER,
  } as const;
  const { scheduler, time } = setup({}, async () => quota);

  time.setNow(1);
  scheduler.start();
  scheduler.enqueue("id", batch());
  await settle();
  assert.equal(scheduler.getBatch("id")?.status, "failed");
  assert.equal(scheduler.getBatch("id")?.stopReason, "scheduling_overflow");
  assert.deepEqual(scheduler.getBatch("id")?.failure, quota);
  assert.deepEqual(scheduler.getBatch("id")?.result, quota);
  assert.equal(scheduler.getBatch("id")?.retriesUsed, 0);
  assert.equal(time.timers.size, 0);
});

test("stop clears timers and allows running work to settle without launching more", async () => {
  const gate = deferred<BatchEmbeddingExecutionResult>();
  const { scheduler, calls, time } = setup({}, async (value) =>
    value.inputs[0].text === "first" ? gate.promise : success(),
  );

  scheduler.start();
  scheduler.enqueue("first", batch("first"));
  scheduler.enqueue("second", batch("second"));
  scheduler.stop();
  gate.resolve(success());
  await settle();
  assert.equal(scheduler.getBatch("first")?.status, "completed");
  assert.equal(scheduler.getBatch("second")?.status, "pending");
  assert.equal(calls.length, 1);
  assert.equal(time.timers.size, 0);
  scheduler.start();
  await settle();
  assert.equal(calls.length, 2);
  scheduler.stop();
  scheduler.stop();
});

test("restart reschedules a deferred batch and clears obsolete timers", async () => {
  let attempt = 0;
  const { scheduler, calls, time } = setup(
    {
      retryPolicy: createEmbeddingRetryPolicy({
        config: { maxRetries: 1, baseDelayMs: 10, maxDelayMs: 10 },
        random: () => 0,
      }),
    },
    async () => (++attempt === 1 ? failure("network_error", 10) : success()),
  );

  scheduler.start();
  scheduler.enqueue("id", batch());
  await settle();
  assert.equal(time.timers.size, 1);
  scheduler.stop();
  assert.equal(time.timers.size, 0);
  time.advance(5);
  scheduler.start();
  assert.equal(time.timers.size, 1);
  assert.equal(time.history.at(-1), 5);
  time.advance(5);
  await settle();
  assert.equal(calls.length, 2);
  assert.equal(scheduler.getBatch("id")?.status, "completed");
});

test("a running failure settles while stopped and does not schedule a timer until restart", async () => {
  const gate = deferred<BatchEmbeddingExecutionResult>();
  const { scheduler, time } = setup({}, async () => gate.promise);

  scheduler.start();
  scheduler.enqueue("id", batch());
  scheduler.stop();
  gate.resolve(failure("network_error", 10));
  await settle();
  assert.equal(scheduler.getBatch("id")?.status, "deferred");
  assert.equal(time.timers.size, 0);
  scheduler.start();
  assert.equal(time.timers.size, 1);
  scheduler.stop();
});

test("query execution remains independent through the shared rate limiter", async () => {
  const time = fakeClock();
  const limiter = createEmbeddingRateLimiter({
    clock: time.options.clock,
    config: {
      maxRequestsPerMinute: 2,
      maxTokensPerMinute: 2,
      reservedQueryTokensPerMinute: 1,
      minuteWindowMs: 1000,
    },
  });
  const execution = createEmbeddingExecutionService({
    rateLimiter: limiter,
    generateBatchEmbeddings: async () => ({ ok: true, data: { embeddings: [] } }),
    generateEmbedding: async () => ({ ok: true, data: { embedding: [1] } }),
  });
  const scheduler = createEmbeddingScheduler({ ...time.options, executionService: execution });

  scheduler.start();
  scheduler.enqueue("id", batch());
  await settle();
  assert.equal(scheduler.getBatch("id")?.status, "completed");
  assert.deepEqual(await execution.executeQueryEmbedding("x"), {
    ok: true,
    data: { embedding: [1] },
  });
  assert.deepEqual(await execution.executeQueryEmbedding("x"), {
    ok: false,
    reason: "temporarily_unavailable",
    retryAfterMs: 1000,
  });
});

test("unexpected execution and policy errors are safe, mark failed and release the worker", async () => {
  for (const usePolicy of [false, true]) {
    const { scheduler, calls } = setup(
      usePolicy
        ? {
            retryPolicy: {
              decide: () => {
                throw new Error("sensitive");
              },
            },
          }
        : {},
      async (value) => {
        if (value.inputs[0].text !== "bad") {
          return success();
        }

        if (usePolicy) {
          return failure();
        }

        throw new Error("sensitive");
      },
    );

    scheduler.start();
    scheduler.enqueue("bad", batch("bad"));
    scheduler.enqueue("good", batch("good"));
    await settle();
    assert.equal(scheduler.getBatch("bad")?.status, "failed");
    assert.equal(scheduler.getBatch("bad")?.stopReason, "unexpected_error");
    const details = scheduler.getBatch("bad")?.failure;

    assert.ok(details && "message" in details);
    assert.equal(details.message, "Embedding execution failed unexpectedly.");
    assert.equal(scheduler.getBatch("good")?.status, "completed");
    assert.equal(calls.length, 2);
  }
});

test("zero delays do not busy-loop and local deferrals never increment provider retries", async () => {
  let attempts = 0;
  const { scheduler, time } = setup(
    {
      retryPolicy: {
        decide: () => ({
          action: "defer",
          retryAfterMs: 0,
          failure: { ok: false, reason: "temporarily_unavailable", retryAfterMs: 0 },
        }),
      },
    },
    async () => {
      if (++attempts > 1) {
        return success();
      }

      return { ok: false, reason: "temporarily_unavailable", retryAfterMs: 0 };
    },
  );

  scheduler.start();
  scheduler.enqueue("id", batch());
  await settle();
  assert.equal(scheduler.getBatch("id")?.nextAttemptAt, 0);
  assert.equal(scheduler.getBatch("id")?.retriesUsed, 0);
  assert.equal(attempts, 1);
  assert.equal(time.history[0], 1);
  time.advance(1);
  await settle();
  assert.equal(attempts, 2);
});

test("protects queued input, execution input, and exposed result snapshots from external mutation", async () => {
  const value = batch();
  const result = success();
  const { scheduler } = setup({}, async (item) => {
    item.inputs[0].text = "mutated";
    if (result.ok) {
      result.data.embeddings[0].embedding.push(3);
    }

    return result;
  });
  const queued = scheduler.enqueue("id", value);

  value.inputs[0].text = "external";
  queued.batch.inputs[0].text = "external snapshot";
  scheduler.start();
  await settle();
  const state = scheduler.getBatch("id");

  assert.equal(state?.batch.inputs[0].text, "a");
  assert.ok(state?.result?.ok);
  if (state?.result?.ok) {
    state.result.data.embeddings[0].embedding.push(4);
  }

  if (result.ok) {
    result.data.embeddings[0].embedding.push(5);
  }

  const again = scheduler.getBatch("id");

  assert.ok(again?.result?.ok);
  if (again?.result?.ok) {
    assert.deepEqual(again.result.data.embeddings[0].embedding, [1, 2, 3]);
  }

  assert.equal(scheduler.getBatch("unknown"), undefined);
});

test("notifies pending, running, deferred and completed only after state updates", async () => {
  const gate = deferred<BatchEmbeddingExecutionResult>();
  const { scheduler, time } = setup({}, async () => gate.promise);
  const events: ScheduledEmbeddingBatch[] = [];
  const observed: (ScheduledEmbeddingBatch | undefined)[] = [];

  scheduler.subscribe((event) => {
    events.push(event);
    observed.push(scheduler.getBatch(event.batchId));
  });
  scheduler.start();
  const queued = scheduler.enqueue("id", batch());

  assert.equal(queued.status, "running");
  assert.deepEqual(
    events.map((event) => event.status),
    ["pending", "running"],
  );
  assert.deepEqual(events, observed);
  gate.resolve({ ok: false, reason: "temporarily_unavailable", retryAfterMs: 10 });
  await settle();
  assert.deepEqual(
    events.map((event) => event.status),
    ["pending", "running", "deferred"],
  );
  assert.equal(events[2].nextAttemptAt, 10);
  assert.deepEqual(events, observed);
  time.advance(10);
  await settle();
  assert.deepEqual(
    events.map((event) => event.status),
    ["pending", "running", "deferred", "running", "deferred"],
  );
  scheduler.stop();
});

test("notifies completion and failure including unexpected and overflow transitions", async () => {
  const events: ScheduledEmbeddingBatch[] = [];
  const { scheduler } = setup();

  scheduler.subscribe((event) => events.push(event));
  scheduler.enqueue("good", batch());
  scheduler.start();
  await settle();
  assert.deepEqual(
    events.map((event) => event.status),
    ["pending", "running", "completed"],
  );
  assert.deepEqual(events[2].result, success());

  for (const kind of ["policy", "unexpected", "overflow"] as const) {
    const seen: ScheduledEmbeddingBatch[] = [];
    const local = setup(
      kind === "unexpected"
        ? {}
        : kind === "overflow"
          ? {}
          : {
              retryPolicy: {
                decide: () => ({
                  action: "stop",
                  reason: "non_retryable",
                  failure: failure("invalid_input"),
                }),
              },
            },
      async () => {
        if (kind === "unexpected") {
          throw new Error("sensitive");
        }

        if (kind === "overflow") {
          return failure("rate_limited", Number.MAX_SAFE_INTEGER);
        }

        return failure("invalid_input");
      },
    );

    if (kind === "overflow") {
      local.time.setNow(1);
    }

    local.scheduler.subscribe((event) => seen.push(event));
    local.scheduler.start();
    local.scheduler.enqueue(kind, batch());
    await settle();
    assert.deepEqual(
      seen.map((event) => event.status),
      ["pending", "running", "failed"],
    );
    assert.equal(
      seen[2].stopReason,
      kind === "policy"
        ? "non_retryable"
        : kind === "unexpected"
          ? "unexpected_error"
          : "scheduling_overflow",
    );
    assert.deepEqual(seen[2].failure, seen[2].result);
  }
});

test("notifies each retry transition with the updated retry count", async () => {
  let attempts = 0;
  const events: ScheduledEmbeddingBatch[] = [];
  const { scheduler, time } = setup(
    {
      retryPolicy: createEmbeddingRetryPolicy({
        config: { maxRetries: 1, baseDelayMs: 10, maxDelayMs: 10 },
        random: () => 0.5,
      }),
    },
    async () => (++attempts === 1 ? failure() : success()),
  );

  scheduler.subscribe((event) => events.push(event));
  scheduler.start();
  scheduler.enqueue("id", batch());
  await settle();
  assert.deepEqual(
    events.map(({ status, retriesUsed }) => [status, retriesUsed]),
    [
      ["pending", 0],
      ["running", 0],
      ["deferred", 0],
    ],
  );
  time.advance(5);
  await settle();
  assert.deepEqual(
    events.map(({ status, retriesUsed }) => [status, retriesUsed]),
    [
      ["pending", 0],
      ["running", 0],
      ["deferred", 0],
      ["running", 0],
      ["completed", 1],
    ],
  );
});

test("supports multiple subscriptions without replay and idempotent independent unsubscription", async () => {
  const { scheduler } = setup();
  const first: ScheduledEmbeddingBatch[] = [];
  const second: ScheduledEmbeddingBatch[] = [];

  scheduler.enqueue("old", batch());
  const listener: EmbeddingSchedulerListener = (event) => first.push(event);
  const removeFirst = scheduler.subscribe(listener);
  const removeDuplicate = scheduler.subscribe(listener);

  scheduler.subscribe((event) => second.push(event));
  assert.equal(first.length, 0);
  assert.equal(second.length, 0);
  scheduler.start();
  await settle();
  assert.deepEqual(
    first.map((event) => event.status),
    ["running", "running", "completed", "completed"],
  );
  assert.deepEqual(
    second.map((event) => event.status),
    ["running", "completed"],
  );
  removeFirst();
  removeFirst();
  scheduler.enqueue("new", batch());
  await settle();
  assert.deepEqual(
    first.filter((event) => event.batchId === "new").map((event) => event.status),
    ["pending", "running", "completed"],
  );
  removeDuplicate();
  removeDuplicate();
  scheduler.enqueue("last", batch());
  await settle();
  assert.equal(
    first.some((event) => event.batchId === "last"),
    false,
  );
  assert.deepEqual(
    second.filter((event) => event.batchId === "last").map((event) => event.status),
    ["pending", "running", "completed"],
  );
});

test("isolates synchronous and asynchronous listener exceptions without awaiting subscriber work", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  const gate = deferred<void>();
  const { scheduler } = setup();
  const events: ScheduledEmbeddingBatch[] = [];

  scheduler.subscribe(() => {
    throw new Error("sensitive sync");
  });
  scheduler.subscribe(() => Promise.reject(new Error("sensitive async")));
  scheduler.subscribe(() => gate.promise);
  scheduler.subscribe((event) => events.push(event));
  scheduler.start();
  scheduler.enqueue("id", batch());
  await settle();
  assert.deepEqual(
    events.map((event) => event.status),
    ["pending", "running", "completed"],
  );
  assert.equal(scheduler.getBatch("id")?.status, "completed");
  assert.equal(log.mock.callCount(), 6);
  assert.deepEqual(
    log.mock.calls.map((call) => call.arguments),
    Array.from({ length: 6 }, () => ["Embedding scheduler listener failed."]),
  );
  gate.resolve();
});

test("detaches snapshots from scheduler and from other subscribers, including result and failure data", async () => {
  const events: ScheduledEmbeddingBatch[] = [];
  const { scheduler } = setup();

  scheduler.subscribe((event) => {
    event.status = "failed";
    event.batch.inputs[0].text = "changed";
    if (event.result?.ok) {
      event.result.data.embeddings[0].embedding[0] = 99;
    }

    if (event.failure && "message" in event.failure) {
      event.failure.message = "changed";
    }
  });
  scheduler.subscribe((event) => events.push(event));
  scheduler.start();
  scheduler.enqueue("good", batch());
  await settle();
  assert.deepEqual(
    events.map((event) => event.status),
    ["pending", "running", "completed"],
  );
  assert.deepEqual(
    events.map((event) => event.batch.inputs[0].text),
    ["a", "a", "a"],
  );
  assert.ok(events[2].result?.ok);
  if (events[2].result?.ok) {
    assert.deepEqual(events[2].result.data.embeddings[0].embedding, [1, 2]);
  }

  assert.equal(scheduler.getBatch("good")?.batch.inputs[0].text, "a");

  const failedEvents: ScheduledEmbeddingBatch[] = [];
  const failed = setup({}, async () => failure("invalid_input"));

  failed.scheduler.subscribe((event) => {
    if (event.failure && "message" in event.failure) {
      event.failure.message = "changed";
    }
  });
  failed.scheduler.subscribe((event) => failedEvents.push(event));
  failed.scheduler.start();
  failed.scheduler.enqueue("bad", batch());
  await settle();
  assert.equal(
    failedEvents[2].failure && "message" in failedEvents[2].failure
      ? failedEvents[2].failure.message
      : undefined,
    "safe failure",
  );
});

test("handles subscriptions and unsubscriptions during delivery without replay or out-of-order reentrant events", async () => {
  const { scheduler } = setup();
  const first: string[] = [];
  const second: string[] = [];
  const third: string[] = [];
  let removeSecond = () => {};

  scheduler.subscribe((event) => {
    first.push(event.status);
    if (event.status === "pending") {
      removeSecond();
      scheduler.subscribe((next) => third.push(next.status));
      scheduler.start();
    }
  });
  removeSecond = scheduler.subscribe((event) => second.push(event.status));
  scheduler.enqueue("id", batch());
  assert.deepEqual(first, ["pending", "running"]);
  assert.deepEqual(second, []);
  assert.deepEqual(third, ["running"]);
  await settle();
  assert.deepEqual(first, ["pending", "running", "completed"]);
  assert.deepEqual(second, []);
  assert.deepEqual(third, ["running", "completed"]);

  const order: string[] = [];
  const reentrant = setup().scheduler;

  reentrant.subscribe((event) => {
    order.push(`A:${event.status}`);
    if (event.status === "pending") {
      reentrant.start();
    }
  });
  reentrant.subscribe((event) => {
    order.push(`B:${event.status}`);
  });
  reentrant.enqueue("id", batch());
  assert.deepEqual(order, ["A:pending", "B:pending", "A:running", "B:running"]);
  await settle();
  assert.deepEqual(order, [
    "A:pending",
    "B:pending",
    "A:running",
    "B:running",
    "A:completed",
    "B:completed",
  ]);
});

test("validates listener registration without replaying state", () => {
  const { scheduler } = setup();

  assert.throws(() => Reflect.apply(scheduler.subscribe, undefined, [null]), TypeError);
  assert.throws(() => Reflect.apply(scheduler.subscribe, undefined, [{}]), TypeError);
  const remove = scheduler.subscribe(() => {});

  remove();
  remove();
});

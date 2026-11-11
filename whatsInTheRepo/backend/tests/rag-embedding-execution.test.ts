import assert from "node:assert/strict";
import { test } from "node:test";

import { config } from "../src/config/env";
import {
  createEmbeddingExecutionService,
  createEmbeddingRateLimiter,
  estimateTokenCount,
  executeBatchEmbedding,
  executeQueryEmbedding,
} from "../src/services/rag";

import type { TestContext } from "node:test";
import type {
  BatchEmbeddingResult,
  EmbeddingBatch,
  EmbeddingRateLimitConfig,
  EmbeddingRateLimitRequest,
  EmbeddingRateLimitResult,
  EmbeddingResult,
} from "../src/services/rag";

const reserved = { ok: true } as const;
const deferred = { ok: false, reason: "temporarily_unavailable", retryAfterMs: 250 } as const;
const rejected = {
  ok: false,
  reason: "permanently_exceeds_capacity",
  constraint: "tokens_per_minute",
  requested: 100,
  limit: 10,
} as const;
const batchSuccess: BatchEmbeddingResult = {
  ok: true,
  data: { embeddings: [{ inputIndex: 8, embedding: [0.25] }] },
};
const querySuccess: EmbeddingResult = { ok: true, data: { embedding: [0.5] } };

function batch(
  texts = ["first", "second"],
  indexes = texts.map((_, index) => index),
): EmbeddingBatch {
  const inputs = texts.map((text, position) => ({
    inputIndex: indexes[position],
    text,
    estimatedTokens: estimateTokenCount(text),
  }));

  return {
    inputs,
    totalEstimatedTokens: inputs.reduce((sum, input) => sum + input.estimatedTokens, 0),
  };
}

function mocks(t: TestContext, reservation: EmbeddingRateLimitResult = reserved) {
  const rateLimiter = {
    tryReserve: t.mock.fn((_request: EmbeddingRateLimitRequest) => reservation),
  };
  const generateBatchEmbeddings = t.mock.fn(
    async (_batch: EmbeddingBatch): Promise<BatchEmbeddingResult> => batchSuccess,
  );
  const generateEmbedding = t.mock.fn(
    async (_text: string): Promise<EmbeddingResult> => querySuccess,
  );
  const service = createEmbeddingExecutionService({
    rateLimiter,
    generateBatchEmbeddings,
    generateEmbedding,
  });

  return { service, rateLimiter, generateBatchEmbeddings, generateEmbedding };
}

test("executes batch and query once and preserves provider success results", async (t) => {
  const { service, rateLimiter, generateBatchEmbeddings, generateEmbedding } = mocks(t);
  const value = batch(["  title: synthetic | text: a  ", "b"], [8, 2]);

  assert.strictEqual(await service.executeBatchEmbedding(value), batchSuccess);
  assert.strictEqual(
    await service.executeQueryEmbedding("  task: code retrieval | query: x  "),
    querySuccess,
  );
  assert.deepEqual(
    rateLimiter.tryReserve.mock.calls.map((call) => call.arguments),
    [
      [{ requestCount: 2, estimatedTokens: value.totalEstimatedTokens, category: "indexing" }],
      [
        {
          requestCount: 1,
          estimatedTokens: estimateTokenCount("  task: code retrieval | query: x  "),
          category: "query",
        },
      ],
    ],
  );
  assert.equal(generateBatchEmbeddings.mock.callCount(), 1);
  assert.deepEqual(generateBatchEmbeddings.mock.calls[0].arguments, [value]);
  assert.equal(generateEmbedding.mock.callCount(), 1);
  assert.deepEqual(generateEmbedding.mock.calls[0].arguments, [
    "  task: code retrieval | query: x  ",
  ]);
});

test("accounts for UTF-8 query tokens and counts each batch input as one quota request", async (t) => {
  const { service, rateLimiter } = mocks(t);
  const text = "हिंदी 😀";

  await service.executeBatchEmbedding(batch(["ab", "c"], [9, 4]));
  await service.executeQueryEmbedding(text);
  assert.deepEqual(
    rateLimiter.tryReserve.mock.calls.map((call) => call.arguments[0]),
    [
      { requestCount: 2, estimatedTokens: 3, category: "indexing" },
      { requestCount: 1, estimatedTokens: 20, category: "query" },
    ],
  );
});

test("shares actual limiter state between indexing and queries in one factory instance", async (t) => {
  let now = 0;
  const rateLimiter = createEmbeddingRateLimiter({
    config: {
      maxRequestsPerMinute: 3,
      maxTokensPerMinute: 10,
      reservedQueryTokensPerMinute: 0,
      minuteWindowMs: 1000,
    },
    clock: () => now,
  });
  const generateBatchEmbeddings = t.mock.fn(
    async (_batch: EmbeddingBatch): Promise<BatchEmbeddingResult> => batchSuccess,
  );
  const generateEmbedding = t.mock.fn(
    async (_text: string): Promise<EmbeddingResult> => querySuccess,
  );
  const service = createEmbeddingExecutionService({
    rateLimiter,
    generateBatchEmbeddings,
    generateEmbedding,
  });

  assert.strictEqual(await service.executeBatchEmbedding(batch(["ab", "cd"])), batchSuccess);
  assert.strictEqual(await service.executeQueryEmbedding("ef"), querySuccess);
  assert.deepEqual(await service.executeQueryEmbedding("x"), {
    ok: false,
    reason: "temporarily_unavailable",
    retryAfterMs: 1000,
  });
  assert.equal(generateBatchEmbeddings.mock.callCount(), 1);
  assert.equal(generateEmbedding.mock.callCount(), 1);
  now = 1000;
  assert.strictEqual(await service.executeQueryEmbedding("x"), querySuccess);
  assert.equal(generateEmbedding.mock.callCount(), 2);
});

test("preserves local deferrals and permanent rejections without calling providers", async (t) => {
  for (const denial of [deferred, rejected]) {
    const { service, rateLimiter, generateBatchEmbeddings, generateEmbedding } = mocks(t, denial);

    assert.strictEqual(await service.executeBatchEmbedding(batch()), denial);
    assert.strictEqual(await service.executeQueryEmbedding("query"), denial);
    assert.equal(rateLimiter.tryReserve.mock.callCount(), 2);
    assert.equal(generateBatchEmbeddings.mock.callCount(), 0);
    assert.equal(generateEmbedding.mock.callCount(), 0);
  }
});

test("invalid batches consume no quota and never call providers", async (t) => {
  const { service, rateLimiter, generateBatchEmbeddings, generateEmbedding } = mocks(t);
  const duplicate = batch(["a", "b"], [2, 2]);
  const wrongInputTokens = batch(["a"]);

  wrongInputTokens.inputs[0].estimatedTokens = 2;
  const wrongTotal = batch(["a"]);

  wrongTotal.totalEstimatedTokens = 2;
  const invalidIndex = batch(["a"], [-1]);
  const invalidText = batch(["a"]);

  Reflect.set(invalidText.inputs[0], "text", null);
  const invalid: unknown[] = [
    null,
    {},
    { inputs: [], totalEstimatedTokens: 0 },
    duplicate,
    wrongInputTokens,
    wrongTotal,
    invalidIndex,
    invalidText,
  ];

  for (const value of invalid) {
    const result = await Reflect.apply(service.executeBatchEmbedding, undefined, [value]);

    assert.deepEqual(result, {
      ok: false,
      reason: "invalid_input",
      statusCode: 400,
      message: "Embedding input must be a non-empty string.",
    });
  }

  assert.equal(rateLimiter.tryReserve.mock.callCount(), 0);
  assert.equal(generateBatchEmbeddings.mock.callCount(), 0);
  assert.equal(generateEmbedding.mock.callCount(), 0);
});

test("oversized batches fail validation before quota and query oversize is permanently rejected without consuming quota", async (t) => {
  const { service, rateLimiter, generateBatchEmbeddings } = mocks(t);
  const budgeted = createEmbeddingExecutionService({
    rateLimiter,
    generateBatchEmbeddings,
    batchConfig: { maxTokensPerInput: 4, maxTokensPerBatch: 4, maxInputsPerBatch: 2 },
  });

  for (const value of [batch(["abcde"]), batch(["abc", "de"]), batch(["a", "b", "c"])]) {
    assert.equal((await budgeted.executeBatchEmbedding(value)).ok, false);
  }

  assert.equal(rateLimiter.tryReserve.mock.callCount(), 0);
  assert.equal(generateBatchEmbeddings.mock.callCount(), 0);
  assert.equal((await service.executeBatchEmbedding(batch(["x".repeat(8001)]))).ok, false);
  assert.equal(rateLimiter.tryReserve.mock.callCount(), 0);

  const generateEmbedding = t.mock.fn(
    async (_text: string): Promise<EmbeddingResult> => querySuccess,
  );
  const realLimiter = createEmbeddingRateLimiter({
    config: { maxTokensPerMinute: 4, reservedQueryTokensPerMinute: 0, minuteWindowMs: 1000 },
    clock: () => 0,
  });
  const queryService = createEmbeddingExecutionService({
    rateLimiter: realLimiter,
    generateEmbedding,
  });

  assert.deepEqual(await queryService.executeQueryEmbedding("abcde"), {
    ok: false,
    reason: "permanently_exceeds_capacity",
    constraint: "tokens_per_minute",
    requested: 5,
    limit: 4,
  });
  assert.equal(generateEmbedding.mock.callCount(), 0);
  assert.strictEqual(await queryService.executeQueryEmbedding("abcd"), querySuccess);
  assert.equal(generateEmbedding.mock.callCount(), 1);
});

test("invalid queries never reach the limiter or provider", async (t) => {
  const { service, rateLimiter, generateEmbedding } = mocks(t);

  for (const value of ["", " ", "\t\n", undefined, null, 1, {}, []]) {
    const result = await Reflect.apply(service.executeQueryEmbedding, undefined, [value]);

    assert.deepEqual(result, {
      ok: false,
      reason: "invalid_input",
      statusCode: 400,
      message: "Embedding input must be a non-empty string.",
    });
  }

  assert.equal(rateLimiter.tryReserve.mock.callCount(), 0);
  assert.equal(generateEmbedding.mock.callCount(), 0);
});

test("enforces the default and configured per-input query budgets before reserving quota", async (t) => {
  const { service, rateLimiter, generateEmbedding } = mocks(t);
  const oversized = "x".repeat(15_000);

  assert.deepEqual(await service.executeQueryEmbedding(oversized), {
    ok: false,
    reason: "invalid_input",
    statusCode: 400,
    message: "Embedding input exceeds the per-input token limit.",
  });
  assert.equal(rateLimiter.tryReserve.mock.callCount(), 0);
  assert.equal(generateEmbedding.mock.callCount(), 0);

  assert.strictEqual(await service.executeQueryEmbedding("x".repeat(8000)), querySuccess);
  assert.equal(rateLimiter.tryReserve.mock.calls[0].arguments[0].estimatedTokens, 8000);
  assert.equal(generateEmbedding.mock.callCount(), 1);

  const budgeted = createEmbeddingExecutionService({
    rateLimiter,
    generateEmbedding,
    batchConfig: { maxTokensPerInput: 4 },
  });

  assert.equal((await budgeted.executeQueryEmbedding("abcde")).ok, false);
  assert.equal(rateLimiter.tryReserve.mock.callCount(), 1);
  assert.strictEqual(await budgeted.executeQueryEmbedding("abcd"), querySuccess);
  assert.equal(rateLimiter.tryReserve.mock.calls[1].arguments[0].estimatedTokens, 4);
  assert.equal(generateEmbedding.mock.callCount(), 2);
});

test("rejects invalid per-input query configuration before reserving quota", async (t) => {
  const { rateLimiter, generateEmbedding } = mocks(t);

  for (const limit of [0, -1, 1.5, Infinity, Number.MAX_SAFE_INTEGER + 1, "4", null]) {
    const batchConfig = { maxTokensPerInput: 4 };

    Reflect.set(batchConfig, "maxTokensPerInput", limit);
    const service = createEmbeddingExecutionService({
      rateLimiter,
      generateEmbedding,
      batchConfig,
    });

    assert.deepEqual(await service.executeQueryEmbedding("x"), {
      ok: false,
      reason: "configuration_error",
      statusCode: 500,
      message: "Gemini embedding is not configured.",
    });
  }

  assert.equal(rateLimiter.tryReserve.mock.callCount(), 0);
  assert.equal(generateEmbedding.mock.callCount(), 0);
});

test("preserves provider failures and does not refund reservations or retry", async (t) => {
  for (const failure of [
    { ok: false, reason: "rate_limited", statusCode: 429, message: "provider detail" },
    { ok: false, reason: "timeout", statusCode: 504, message: "provider detail" },
    { ok: false, reason: "authentication_failed", statusCode: 403, message: "provider detail" },
  ] as const) {
    const limiter = createEmbeddingRateLimiter({
      config: { maxRequestsPerMinute: 1, minuteWindowMs: 1000 },
      clock: () => 0,
    });
    const generateBatchEmbeddings = t.mock.fn(
      async (_batch: EmbeddingBatch): Promise<BatchEmbeddingResult> => failure,
    );
    const generateEmbedding = t.mock.fn(async (_text: string): Promise<EmbeddingResult> => failure);
    const service = createEmbeddingExecutionService({
      rateLimiter: limiter,
      generateBatchEmbeddings,
      generateEmbedding,
    });

    assert.strictEqual(await service.executeBatchEmbedding(batch(["a"])), failure);
    assert.deepEqual(await service.executeQueryEmbedding("b"), {
      ok: false,
      reason: "temporarily_unavailable",
      retryAfterMs: 1000,
    });
    assert.equal(generateBatchEmbeddings.mock.callCount(), 1);
    assert.equal(generateEmbedding.mock.callCount(), 0);

    const queryLimiter = createEmbeddingRateLimiter({
      config: { maxRequestsPerMinute: 1, minuteWindowMs: 1000 },
      clock: () => 0,
    });
    const queryService = createEmbeddingExecutionService({
      rateLimiter: queryLimiter,
      generateEmbedding,
    });

    assert.strictEqual(await queryService.executeQueryEmbedding("a"), failure);
    assert.deepEqual(await queryService.executeQueryEmbedding("b"), {
      ok: false,
      reason: "temporarily_unavailable",
      retryAfterMs: 1000,
    });
    assert.equal(generateEmbedding.mock.callCount(), 1);
  }
});

test("snapshots batches before reserving and protects caller input during provider execution", async (t) => {
  const value = batch(["first", "second"], [8, 2]);
  const original = structuredClone(value);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const rateLimiter = {
    tryReserve: t.mock.fn(() => {
      value.inputs[0].text = "changed by limiter";
      value.inputs.reverse();

      return reserved;
    }),
  };
  const generateBatchEmbeddings = t.mock.fn(
    async (snapshot: EmbeddingBatch): Promise<BatchEmbeddingResult> => {
      assert.deepEqual(snapshot, original);
      assert.notStrictEqual(snapshot, value);
      assert.notStrictEqual(snapshot.inputs, value.inputs);
      assert.notStrictEqual(snapshot.inputs[0], value.inputs[0]);
      await gate;
      assert.deepEqual(snapshot, original);

      return batchSuccess;
    },
  );
  const service = createEmbeddingExecutionService({ rateLimiter, generateBatchEmbeddings });
  const pending = service.executeBatchEmbedding(value);

  value.inputs.splice(0);
  value.totalEstimatedTokens = 100;
  release();
  assert.strictEqual(await pending, batchSuccess);
  assert.equal(generateBatchEmbeddings.mock.callCount(), 1);
});

test("supports canonical provider names and does not share limiter state across factory instances", async (t) => {
  let now = 0;
  const config: Partial<EmbeddingRateLimitConfig> = {
    maxRequestsPerMinute: 1,
    minuteWindowMs: 1000,
  };
  const firstLimiter = createEmbeddingRateLimiter({ config, clock: () => now });
  const secondLimiter = createEmbeddingRateLimiter({ config, clock: () => now });
  const generateBatchEmbeddings = t.mock.fn(
    async (_batch: EmbeddingBatch): Promise<BatchEmbeddingResult> => batchSuccess,
  );
  const generateEmbedding = t.mock.fn(
    async (_text: string): Promise<EmbeddingResult> => querySuccess,
  );
  const first = createEmbeddingExecutionService({
    rateLimiter: firstLimiter,
    generateBatchEmbeddings,
    generateEmbedding,
  });
  const second = createEmbeddingExecutionService({
    rateLimiter: secondLimiter,
    generateBatchEmbeddings,
    generateEmbedding,
  });

  assert.strictEqual(await first.executeBatchEmbedding(batch(["x"])), batchSuccess);
  assert.strictEqual(await second.executeQueryEmbedding("x"), querySuccess);
  assert.deepEqual(await first.executeQueryEmbedding("y"), {
    ok: false,
    reason: "temporarily_unavailable",
    retryAfterMs: 1000,
  });
  now = 1000;
  assert.strictEqual(await first.executeQueryEmbedding("y"), querySuccess);
});

test("default execution functions share one limiter and charge each batch input as one request", async (t) => {
  const original = config.geminiApiKey;

  t.after(() => {
    config.geminiApiKey = original;
  });
  config.geminiApiKey = "synthetic-key";
  const fetch = t.mock.method(
    global,
    "fetch",
    async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).endsWith(":batchEmbedContents")) {
        const body = JSON.parse(String(init?.body));

        return Response.json({
          embeddings: body.requests.map(() => ({ values: [0.5, ...Array(767).fill(0)] })),
        });
      }

      return Response.json({ embedding: { values: [0.5, ...Array(767).fill(0)] } });
    },
  );

  assert.equal((await executeBatchEmbedding(batch(["a", "b"]))).ok, true);
  for (let index = 0; index < 78; index++) {
    assert.equal((await executeQueryEmbedding("x")).ok, true);
  }

  const denied = await executeQueryEmbedding("x");

  assert.equal(denied.ok, false);
  if (denied.ok || denied.reason !== "temporarily_unavailable") {
    assert.fail("Expected a local quota deferral.");
  }

  assert.ok(denied.retryAfterMs > 0 && denied.retryAfterMs <= 60_000);
  assert.equal(fetch.mock.callCount(), 79);
});

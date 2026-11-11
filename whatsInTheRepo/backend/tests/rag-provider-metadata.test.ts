import assert from "node:assert/strict";
import { test } from "node:test";

import {
  createBatchEmbeddingService,
  createEmbeddingExecutionService,
  createEmbeddingService,
} from "../src/services/rag";
import { parseRetryAfter } from "../src/services/rag/embeddings/generation/provider-metadata";

import type {
  BatchEmbeddingExecutionResult,
  BatchEmbeddingResult,
  EmbeddingBatch,
  EmbeddingFailure,
  EmbeddingResult,
  QueryEmbeddingExecutionResult,
} from "../src/services/rag";

const now = Date.UTC(2026, 11, 31, 12, 0, 0);
const batch: EmbeddingBatch = {
  inputs: [{ inputIndex: 7, text: "test", estimatedTokens: 4 }],
  totalEstimatedTokens: 4,
};

function failure(
  result:
    | EmbeddingResult
    | BatchEmbeddingResult
    | QueryEmbeddingExecutionResult
    | BatchEmbeddingExecutionResult,
): EmbeddingFailure {
  assert.equal(result.ok, false);
  if (result.ok) {
    assert.fail("Expected failure.");
  }

  assert.ok("statusCode" in result);

  return result;
}

function services(status: number, retryAfter?: string) {
  const fetch = async () =>
    new Response("sensitive provider body", {
      status,
      headers:
        retryAfter === undefined
          ? undefined
          : { "Retry-After": retryAfter, "X-Sensitive": "private" },
    });
  const config = { fetch, getApiKey: () => "synthetic-key", logError: () => {} };

  return { single: createEmbeddingService(config), batch: createBatchEmbeddingService(config) };
}

test("parses nonnegative integer seconds safely and returns zero", () => {
  for (const [value, expected] of [
    ["0", 0],
    ["1", 1000],
    ["0012", 12000],
    [" 42 ", 42000],
    [
      String(Math.floor(Number.MAX_SAFE_INTEGER / 1000)),
      Math.floor(Number.MAX_SAFE_INTEGER / 1000) * 1000,
    ],
  ] as const) {
    assert.equal(parseRetryAfter(value, now), expected);
  }
});

test("parses standard and obsolete HTTP-date formats relative to injected wall-clock time", () => {
  assert.equal(parseRetryAfter("Thu, 31 Dec 2026 12:00:05 GMT", now), 5000);
  assert.equal(parseRetryAfter("Thursday, 31-Dec-26 12:00:05 GMT", now), 5000);
  assert.equal(parseRetryAfter("Thu Dec 31 12:00:05 2026", now), 5000);
  assert.equal(parseRetryAfter("Fri, 01 Jan 2027 00:00:00 GMT", now - 1000), 43_201_000);
  assert.equal(parseRetryAfter("Fri Jan  1 00:00:00 2027", now), 43_200_000);
  assert.equal(parseRetryAfter("Thu, 31 Dec 2026 11:59:59 GMT", now), 0);
  assert.equal(parseRetryAfter("Thu, 31 Dec 2026 12:00:00 GMT", now), 0);
  assert.equal(parseRetryAfter("Thu, 31 Dec 2026 12:00:00 GMT", now + 1), 0);
  assert.equal(parseRetryAfter("Thu, 31 Dec 2026 12:00:01 GMT", now + 999), 1);
});

test("applies the complete RFC 850 50-year boundary including hours, minutes, seconds and milliseconds", () => {
  const boundary = Date.UTC(2026, 0, 1, 12, 30, 45, 500);
  const future = Date.UTC(2076, 0, 1, 12, 30, 45);

  assert.equal(parseRetryAfter("Wednesday, 01-Jan-76 12:30:45 GMT", boundary), future - boundary);
  assert.equal(parseRetryAfter("Wednesday, 01-Jan-76 12:30:46 GMT", boundary), undefined);
  assert.equal(
    parseRetryAfter("Wednesday, 01-Jan-76 12:30:44 GMT", boundary),
    future - 1000 - boundary,
  );
  assert.equal(
    parseRetryAfter("Wednesday, 01-Jan-76 12:30:45 GMT", boundary - 500),
    future - boundary + 500,
  );
  assert.equal(
    parseRetryAfter("Wednesday, 01-Jan-76 12:30:45 GMT", boundary - 499),
    future - boundary + 499,
  );
  assert.equal(parseRetryAfter("Wednesday, 01-Jan-76 12:30:45 GMT", boundary - 501), undefined);
  assert.equal(parseRetryAfter("Thursday, 01-Jan-76 12:30:46 GMT", boundary), 0);
});

test("rejects missing, malformed, negative and unsafe values without exposing input", () => {
  for (const value of [
    undefined,
    null,
    "",
    " ",
    "-1",
    "+1",
    "1.5",
    "1e3",
    "Infinity",
    "NaN",
    "9007199254740992",
    "9007199254740991",
    String(Math.floor(Number.MAX_SAFE_INTEGER / 1000) + 1),
    "sensitive provider header",
    "Thu, 32 Dec 2026 12:00:05 GMT",
    "Thu, 31 Feb 2026 12:00:05 GMT",
    "Thu, 31 Dec 2026 25:00:05 GMT",
    "Thu, 31 Dec 2026 12:60:05 GMT",
    "Fri, 31 Dec 2026 12:00:05 GMT",
    "Thu, 31 Dec 2026 12:00:05 PST",
    "2026-12-31",
    "Thu Dec 31 12:00:05 2026 GMT",
  ]) {
    assert.equal(parseRetryAfter(value, now), undefined);
  }

  assert.equal(parseRetryAfter("Thu, 31 Dec 2026 12:00:05 GMT", NaN), undefined);
});

test("preserves HTTP provider status and existing application mappings consistently for single and batch", async () => {
  for (const [status, reason, applicationStatus] of [
    [400, "provider_failure", 502],
    [401, "authentication_failed", 401],
    [403, "authentication_failed", 403],
    [404, "provider_failure", 502],
    [429, "rate_limited", 429],
    [500, "provider_failure", 502],
    [502, "provider_failure", 502],
    [503, "provider_failure", 502],
    [504, "provider_failure", 502],
  ] as const) {
    const { single, batch: batched } = services(status, "3");
    const singleFailure = failure(await single("test"));
    const batchFailure = failure(await batched(batch));

    assert.deepEqual(singleFailure, batchFailure);
    assert.equal(singleFailure.reason, reason);
    assert.equal(singleFailure.statusCode, applicationStatus);
    assert.equal(singleFailure.providerStatusCode, status);
    assert.equal(singleFailure.retryAfterMs, 3000);
    assert.ok(!JSON.stringify(singleFailure).includes("sensitive"));
    assert.ok(!JSON.stringify(singleFailure).includes("private"));
  }
});

test("ignores missing or malformed retry headers while preserving provider status", async () => {
  for (const header of [undefined, "", "-5", "not a date", "9007199254740992"]) {
    const { single, batch: batched } = services(429, header);

    for (const result of [failure(await single("test")), failure(await batched(batch))]) {
      assert.equal(result.providerStatusCode, 429);
      assert.equal("retryAfterMs" in result, false);
    }
  }

  const { single, batch: batched } = services(503, "0");

  assert.equal(failure(await single("test")).retryAfterMs, 0);
  assert.equal(failure(await batched(batch)).retryAfterMs, 0);
});

test("does not attach provider metadata to local or successful responses", async () => {
  const singleConfig = createEmbeddingService({ getApiKey: () => undefined });
  const batchConfig = createBatchEmbeddingService({ getApiKey: () => undefined });

  for (const result of [failure(await singleConfig("test")), failure(await batchConfig(batch))]) {
    assert.equal(result.reason, "configuration_error");
    assert.equal("providerStatusCode" in result, false);
    assert.equal("retryAfterMs" in result, false);
  }

  const single = createEmbeddingService({
    fetch: async () => {
      throw new Error("sensitive network");
    },
    getApiKey: () => "key",
    logError: () => {},
  });
  const batched = createBatchEmbeddingService({
    fetch: async () => {
      throw new Error("sensitive network");
    },
    getApiKey: () => "key",
    logError: () => {},
  });

  for (const result of [failure(await single("test")), failure(await batched(batch))]) {
    assert.equal(result.reason, "network_error");
    assert.equal("providerStatusCode" in result, false);
    assert.equal("retryAfterMs" in result, false);
  }

  const success = createEmbeddingService({
    fetch: async () =>
      Response.json(
        { embedding: { values: [1, ...Array(767).fill(0)] } },
        { headers: { "Retry-After": "3" } },
      ),
    getApiKey: () => "key",
  });

  assert.deepEqual(await success("test"), {
    ok: true,
    data: { embedding: [1, ...Array(767).fill(0)] },
  });
});

test("propagates provider metadata unchanged through embedding execution", async () => {
  const { single, batch: batched } = services(429, "2");
  const service = createEmbeddingExecutionService({
    rateLimiter: { tryReserve: () => ({ ok: true }) },
    generateEmbedding: single,
    generateBatchEmbeddings: batched,
  });
  const singleFailure = failure(await service.executeQueryEmbedding("test"));
  const batchFailure = failure(await service.executeBatchEmbedding(batch));

  assert.deepEqual(singleFailure, batchFailure);
  assert.equal(singleFailure.providerStatusCode, 429);
  assert.equal(singleFailure.retryAfterMs, 2000);
});

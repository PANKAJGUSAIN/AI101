import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { test } from "node:test";

import {
  createEmbeddingRateLimiter,
  DEFAULT_EMBEDDING_RATE_LIMIT_CONFIG,
  EMBEDDING_RATE_LIMIT_DAY_WINDOW_MS,
} from "../src/services/rag";

import type { EmbeddingRateLimitConfig, EmbeddingRateLimitRequest } from "../src/services/rag";

function setup(overrides: Partial<EmbeddingRateLimitConfig> = {}) {
  let time = 0;
  const clock = () => time;
  const config = {
    maxRequestsPerMinute: 100,
    maxTokensPerMinute: 100,
    maxRequestsPerDay: 100,
    reservedQueryTokensPerMinute: 0,
    minuteWindowMs: 1000,
    dayWindowMs: 10_000,
    ...overrides,
  };

  return {
    limiter: createEmbeddingRateLimiter({ config, clock }),
    setTime: (value: number) => {
      time = value;
    },
  };
}

const request = (
  requestCount = 1,
  estimatedTokens = 1,
  category: EmbeddingRateLimitRequest["category"] = "query",
) => ({
  requestCount,
  estimatedTokens,
  category,
});
const reserved = { ok: true };
const retry = (retryAfterMs: number) => ({
  ok: false,
  reason: "temporarily_unavailable",
  retryAfterMs,
});
const permanent = (constraint: string, requested: number, limit: number) => ({
  ok: false,
  reason: "permanently_exceeds_capacity",
  constraint,
  requested,
  limit,
});

test("exposes defaults and supports successful reservations with default and custom configuration", () => {
  assert.deepEqual(DEFAULT_EMBEDDING_RATE_LIMIT_CONFIG, {
    maxRequestsPerMinute: 80,
    maxTokensPerMinute: 24_000,
    maxRequestsPerDay: 800,
    reservedQueryTokensPerMinute: 4_000,
    minuteWindowMs: 60_000,
  });
  assert.equal(EMBEDDING_RATE_LIMIT_DAY_WINDOW_MS, 86_400_000);
  const defaults = createEmbeddingRateLimiter();

  assert.deepEqual(defaults.tryReserve(request()), reserved);
  const { limiter } = setup();

  assert.deepEqual(limiter.tryReserve(request()), reserved);
  assert.deepEqual(limiter.tryReserve(request(2, 3, "indexing")), reserved);
});

test("enforces RPM independently and releases exact sliding-window boundaries", () => {
  const { limiter, setTime } = setup({ maxRequestsPerMinute: 2 });

  assert.deepEqual(limiter.tryReserve(request()), reserved);
  setTime(200);
  assert.deepEqual(limiter.tryReserve(request()), reserved);
  assert.deepEqual(limiter.tryReserve(request()), retry(800));
  setTime(999);
  assert.deepEqual(limiter.tryReserve(request()), retry(1));
  setTime(1000);
  assert.deepEqual(limiter.tryReserve(request()), reserved);
  assert.deepEqual(limiter.tryReserve(request()), retry(200));
});

test("enforces TPM independently and releases only enough token weight for an exact fit", () => {
  const { limiter, setTime } = setup({ maxTokensPerMinute: 10 });

  assert.deepEqual(limiter.tryReserve(request(1, 4)), reserved);
  setTime(200);
  assert.deepEqual(limiter.tryReserve(request(1, 3)), reserved);
  setTime(300);
  assert.deepEqual(limiter.tryReserve(request(1, 8)), retry(900));
  assert.deepEqual(limiter.tryReserve(request(1, 3)), reserved);
  assert.deepEqual(limiter.tryReserve(request(1, 1)), retry(700));
  setTime(1000);
  assert.deepEqual(limiter.tryReserve(request(1, 4)), reserved);
});

test("enforces the rolling daily request quota independently of minute limits", () => {
  const { limiter, setTime } = setup({ maxRequestsPerDay: 5 });

  assert.deepEqual(limiter.tryReserve(request(3)), reserved);
  setTime(1000);
  assert.deepEqual(limiter.tryReserve(request(2)), reserved);
  setTime(1001);
  assert.deepEqual(limiter.tryReserve(request()), retry(8999));
  setTime(9999);
  assert.deepEqual(limiter.tryReserve(request()), retry(1));
  setTime(10_000);
  assert.deepEqual(limiter.tryReserve(request(3)), reserved);
  assert.deepEqual(limiter.tryReserve(request()), retry(1000));
});

test("defaults the daily quota to a rolling 24 hours rather than a calendar reset", () => {
  let time = 1000;
  const limiter = createEmbeddingRateLimiter({
    config: { maxRequestsPerDay: 1 },
    clock: () => time,
  });

  assert.deepEqual(limiter.tryReserve(request()), reserved);
  time = 86_400_999;
  assert.deepEqual(limiter.tryReserve(request()), retry(1));
  time = 86_401_000;
  assert.deepEqual(limiter.tryReserve(request()), reserved);
});

test("takes the maximum retry across minute requests, minute tokens and daily requests", () => {
  const { limiter, setTime } = setup({
    maxRequestsPerMinute: 3,
    maxTokensPerMinute: 10,
    maxRequestsPerDay: 4,
    dayWindowMs: 2000,
  });

  assert.deepEqual(limiter.tryReserve(request(1, 4)), reserved);
  setTime(200);
  assert.deepEqual(limiter.tryReserve(request(1, 3, "indexing")), reserved);
  setTime(400);
  assert.deepEqual(limiter.tryReserve(request(1, 2)), reserved);
  assert.deepEqual(limiter.tryReserve(request(2, 5)), retry(1600));
  setTime(1000);
  assert.deepEqual(limiter.tryReserve(request(2, 5)), retry(1000));
  setTime(2000);
  assert.deepEqual(limiter.tryReserve(request(2, 5)), reserved);
});

test("reserves token capacity for queries without prioritizing a queue", () => {
  const { limiter, setTime } = setup({ maxTokensPerMinute: 10, reservedQueryTokensPerMinute: 4 });

  assert.deepEqual(limiter.tryReserve(request(1, 6, "indexing")), reserved);
  assert.deepEqual(limiter.tryReserve(request(1, 1, "indexing")), retry(1000));
  assert.deepEqual(limiter.tryReserve(request(1, 4, "query")), reserved);
  assert.deepEqual(limiter.tryReserve(request(1, 1, "query")), retry(1000));
  setTime(1000);
  assert.deepEqual(limiter.tryReserve(request(1, 10, "query")), reserved);
  assert.deepEqual(limiter.tryReserve(request(1, 1, "indexing")), retry(1000));
});

test("indexing must satisfy shared and indexing-specific token capacity separately", () => {
  const { limiter, setTime } = setup({ maxTokensPerMinute: 10, reservedQueryTokensPerMinute: 4 });

  assert.deepEqual(limiter.tryReserve(request(1, 4, "query")), reserved);
  setTime(200);
  assert.deepEqual(limiter.tryReserve(request(1, 4, "indexing")), reserved);
  setTime(300);
  assert.deepEqual(limiter.tryReserve(request(1, 3, "indexing")), retry(900));
  assert.deepEqual(limiter.tryReserve(request(1, 2, "query")), reserved);
  assert.deepEqual(limiter.tryReserve(request(1, 1, "indexing")), retry(700));
  setTime(1000);
  assert.deepEqual(limiter.tryReserve(request(1, 2, "indexing")), reserved);
});

test("query and indexing share minute and daily request limits", () => {
  const { limiter, setTime } = setup({ maxRequestsPerMinute: 2, maxRequestsPerDay: 3 });

  assert.deepEqual(limiter.tryReserve(request(1, 1, "indexing")), reserved);
  assert.deepEqual(limiter.tryReserve(request(1, 1, "query")), reserved);
  assert.deepEqual(limiter.tryReserve(request(1, 1, "indexing")), retry(1000));
  setTime(1000);
  assert.deepEqual(limiter.tryReserve(request(1, 1, "query")), reserved);
  setTime(2000);
  assert.deepEqual(limiter.tryReserve(request(1, 1, "indexing")), retry(8000));
});

test("allows multiple immediate reservations without over-allocation or counting failures", () => {
  const { limiter } = setup({ maxRequestsPerMinute: 3, maxTokensPerMinute: 10 });

  assert.deepEqual(limiter.tryReserve(request(1, 3)), reserved);
  assert.deepEqual(limiter.tryReserve(request(1, 3)), reserved);
  assert.deepEqual(limiter.tryReserve(request(1, 3)), reserved);
  assert.deepEqual(limiter.tryReserve(request(1, 1)), retry(1000));
  assert.deepEqual(limiter.tryReserve(request(1, 1)), retry(1000));
  assert.deepEqual(limiter.tryReserve(request(1, 1)), retry(1000));
});

test("reports permanent oversized requests without an indefinite retry", () => {
  const { limiter } = setup({
    maxRequestsPerMinute: 3,
    maxRequestsPerDay: 2,
    maxTokensPerMinute: 10,
    reservedQueryTokensPerMinute: 4,
  });

  assert.deepEqual(limiter.tryReserve(request(4, 1)), permanent("requests_per_minute", 4, 3));
  assert.deepEqual(limiter.tryReserve(request(3, 1)), permanent("requests_per_day", 3, 2));
  assert.deepEqual(limiter.tryReserve(request(1, 11)), permanent("tokens_per_minute", 11, 10));
  assert.deepEqual(
    limiter.tryReserve(request(1, 7, "indexing")),
    permanent("indexing_tokens_per_minute", 7, 6),
  );
  assert.deepEqual(limiter.tryReserve(request(1, 7, "query")), reserved);
  assert.deepEqual(limiter.tryReserve(request(1, 1, "query")), reserved);
  const noIndexing = setup({ maxTokensPerMinute: 10, reservedQueryTokensPerMinute: 10 }).limiter;

  assert.deepEqual(
    noIndexing.tryReserve(request(1, 1, "indexing")),
    permanent("indexing_tokens_per_minute", 1, 0),
  );
});

test("validates configuration and reserved capacity at runtime", () => {
  const fields = [
    "maxRequestsPerMinute",
    "maxTokensPerMinute",
    "maxRequestsPerDay",
    "minuteWindowMs",
    "dayWindowMs",
  ] as const;

  for (const field of fields) {
    for (const value of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, "2", null]) {
      assert.throws(
        () =>
          Reflect.apply(createEmbeddingRateLimiter, undefined, [{ config: { [field]: value } }]),
        TypeError,
      );
    }
  }

  for (const value of [-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, "2", null]) {
    assert.throws(
      () =>
        Reflect.apply(createEmbeddingRateLimiter, undefined, [
          { config: { reservedQueryTokensPerMinute: value } },
        ]),
      TypeError,
    );
  }

  assert.throws(
    () =>
      createEmbeddingRateLimiter({
        config: { maxTokensPerMinute: 10, reservedQueryTokensPerMinute: 11 },
      }),
    TypeError,
  );
  assert.throws(() => Reflect.apply(createEmbeddingRateLimiter, undefined, [null]), TypeError);
  assert.throws(() => Reflect.apply(createEmbeddingRateLimiter, undefined, [[]]), TypeError);
  assert.throws(
    () => Reflect.apply(createEmbeddingRateLimiter, undefined, [{ config: null }]),
    TypeError,
  );
  assert.throws(
    () => Reflect.apply(createEmbeddingRateLimiter, undefined, [{ clock: 1 }]),
    TypeError,
  );
  assert.throws(
    () => Reflect.apply(createEmbeddingRateLimiter, undefined, [{ clock: null }]),
    TypeError,
  );
  assert.throws(
    () => Reflect.apply(createEmbeddingRateLimiter, undefined, [{ now: () => 0 }]),
    TypeError,
  );
  assert.throws(
    () => Reflect.apply(createEmbeddingRateLimiter, undefined, [{ maxRequestsPerMinute: 1 }]),
    TypeError,
  );
});

test("validates reservation counts, token counts and category without consuming capacity", () => {
  const { limiter } = setup({ maxRequestsPerMinute: 1 });

  for (const field of ["requestCount", "estimatedTokens"] as const) {
    for (const value of [
      0,
      -1,
      1.5,
      NaN,
      Infinity,
      Number.MAX_SAFE_INTEGER + 1,
      "1",
      null,
      undefined,
    ]) {
      assert.throws(
        () => Reflect.apply(limiter.tryReserve, undefined, [{ ...request(), [field]: value }]),
        TypeError,
      );
    }
  }

  for (const value of ["other", "", null, undefined, 1]) {
    assert.throws(
      () => Reflect.apply(limiter.tryReserve, undefined, [{ ...request(), category: value }]),
      TypeError,
    );
  }

  assert.throws(() => Reflect.apply(limiter.tryReserve, undefined, [null]), TypeError);
  assert.throws(() => Reflect.apply(limiter.tryReserve, undefined, [1, 1]), TypeError);
  assert.throws(() => Reflect.apply(limiter.tryReserve, undefined, [1, 1, "query"]), TypeError);
  assert.deepEqual(limiter.tryReserve(request()), reserved);
  assert.deepEqual(limiter.tryReserve(request()), retry(1000));
});

test("supports injectable clocks and rejects invalid or backwards timestamps without unsafe arithmetic", () => {
  let now = Number.MAX_SAFE_INTEGER;
  const limiter = createEmbeddingRateLimiter({ clock: () => now });

  assert.deepEqual(limiter.tryReserve(request()), reserved);
  assert.deepEqual(limiter.tryReserve(request()), reserved);
  now--;
  assert.throws(() => limiter.tryReserve(request()), TypeError);
  for (const value of [-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    const invalid = createEmbeddingRateLimiter({ clock: () => value });

    assert.throws(() => invalid.tryReserve(request()), TypeError);
  }

  const options = createEmbeddingRateLimiter({
    config: { maxRequestsPerMinute: 1 },
    clock: () => 0,
  });

  assert.deepEqual(options.tryReserve(request()), reserved);
  assert.deepEqual(options.tryReserve(request()), retry(60_000));
});

test("the default clock uses floored monotonic performance time rather than wall-clock changes", (t) => {
  let time = 100.9;
  let wallClock = 0;
  const monotonic = t.mock.method(performance, "now", () => time);
  const wall = t.mock.method(Date, "now", () => wallClock);
  const limiter = createEmbeddingRateLimiter({
    config: { maxRequestsPerMinute: 1, minuteWindowMs: 1000 },
  });

  assert.deepEqual(limiter.tryReserve(request()), reserved);
  time = 101.8;
  wallClock = 1_000_000;
  assert.deepEqual(limiter.tryReserve(request()), retry(999));
  time = 1100.9;
  assert.deepEqual(limiter.tryReserve(request()), reserved);
  monotonic.mock.restore();
  wall.mock.restore();
});

test("limiter instances are independent and failed reservations do not reserve daily capacity", () => {
  const first = setup({ maxRequestsPerMinute: 1, maxRequestsPerDay: 2 });
  const second = setup({ maxRequestsPerMinute: 1, maxRequestsPerDay: 2 });

  assert.deepEqual(first.limiter.tryReserve(request()), reserved);
  assert.deepEqual(first.limiter.tryReserve(request()), retry(1000));
  assert.deepEqual(second.limiter.tryReserve(request()), reserved);
  first.setTime(1000);
  assert.deepEqual(first.limiter.tryReserve(request()), reserved);
  first.setTime(2000);
  assert.deepEqual(first.limiter.tryReserve(request()), retry(8000));
});

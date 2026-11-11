import assert from "node:assert/strict";
import { test } from "node:test";

import { createEmbeddingRetryPolicy, DEFAULT_EMBEDDING_RETRY_CONFIG } from "../src/services/rag";

import type {
  EmbeddingFailure,
  EmbeddingFailureReason,
  EmbeddingRetryConfig,
} from "../src/services/rag";

function failure(
  reason: EmbeddingFailureReason = "network_error",
  providerStatusCode?: number,
  retryAfterMs?: number,
): EmbeddingFailure {
  return {
    ok: false,
    reason,
    statusCode: 502,
    message: "original sanitized message",
    ...(providerStatusCode === undefined ? {} : { providerStatusCode }),
    ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
  };
}

test("exposes defaults and makes retries without mutating failure details", () => {
  assert.deepEqual(DEFAULT_EMBEDDING_RETRY_CONFIG, {
    maxRetries: 3,
    baseDelayMs: 1000,
    maxDelayMs: 30000,
  });
  const policy = createEmbeddingRetryPolicy({ random: () => 0.5 });
  const original = Object.freeze(failure("provider_failure", 503, 2000));
  const result = policy.decide(original, 0);

  assert.deepEqual(result, { action: "retry", delayMs: 2000, failure: original });
  assert.strictEqual(result.failure, original);
  assert.deepEqual(original, failure("provider_failure", 503, 2000));
});

test("classifies every failure reason and retryable provider status", () => {
  const policy = createEmbeddingRetryPolicy({ random: () => 0 });

  for (const reason of ["rate_limited", "network_error", "timeout"] as const) {
    assert.equal(policy.decide(failure(reason), 0).action, "retry");
  }

  for (const reason of [
    "configuration_error",
    "invalid_input",
    "authentication_failed",
    "invalid_response",
  ] as const) {
    assert.deepEqual(policy.decide(failure(reason, 503), 0), {
      action: "stop",
      reason: "non_retryable",
      failure: failure(reason, 503),
    });
  }

  for (const status of [500, 502, 503, 504]) {
    assert.equal(policy.decide(failure("provider_failure", status), 0).action, "retry");
  }

  for (const status of [undefined, 400, 401, 403, 404, 408, 409, 418, 429, 501, 505, 599]) {
    assert.deepEqual(policy.decide(failure("provider_failure", status), 0), {
      action: "stop",
      reason: "non_retryable",
      failure: failure("provider_failure", status),
    });
  }
});

test("applies capped exponential backoff and full jitter at each retry index", () => {
  for (const [sample, delays] of [
    [0, [0, 0, 0, 0, 0]],
    [0.5, [500, 1000, 2000, 2000, 2000]],
    [0.999999, [999, 1999, 3999, 3999, 3999]],
  ] as const) {
    const policy = createEmbeddingRetryPolicy({
      config: { maxRetries: 10, maxDelayMs: 4000 },
      random: () => sample,
    });

    assert.deepEqual(
      [0, 1, 2, 3, 4].map((count) => {
        const result = policy.decide(failure(), count);

        assert.equal(result.action, "retry");
        if (result.action !== "retry") {
          assert.fail();
        }

        return result.delayMs;
      }),
      delays,
    );
  }
});

test("respects retry-after greater than backoff and cap without exposing raw values", () => {
  const policy = createEmbeddingRetryPolicy({ random: () => 0.5 });

  assert.deepEqual(policy.decide(failure("rate_limited", 429, 60_000), 0), {
    action: "retry",
    delayMs: 60_000,
    failure: failure("rate_limited", 429, 60_000),
  });
  assert.deepEqual(policy.decide(failure("rate_limited", 429, 250), 0), {
    action: "retry",
    delayMs: 500,
    failure: failure("rate_limited", 429, 250),
  });
  assert.deepEqual(policy.decide(failure("rate_limited", 429, 0), 0), {
    action: "retry",
    delayMs: 500,
    failure: failure("rate_limited", 429, 0),
  });
});

test("three retries permit four attempts; zero retries and exhaustion stop without sampling random", () => {
  let calls = 0;
  const policy = createEmbeddingRetryPolicy({
    random: () => {
      calls++;

      return 0;
    },
  });

  for (let index = 0; index < 3; index++) {
    assert.equal(policy.decide(failure(), index).action, "retry");
  }

  assert.deepEqual(policy.decide(failure(), 3), {
    action: "stop",
    reason: "exhausted",
    failure: failure(),
  });
  assert.equal(calls, 3);
  const zero = createEmbeddingRetryPolicy({
    config: { maxRetries: 0 },
    random: () => {
      throw new Error("must not sample");
    },
  });

  assert.deepEqual(zero.decide(failure(), 0), {
    action: "stop",
    reason: "exhausted",
    failure: failure(),
  });
});

test("defers local quota independently of retry count and preserves permanent rejection details", () => {
  const policy = createEmbeddingRetryPolicy({
    config: { maxRetries: 0 },
    random: () => {
      throw new Error("must not sample");
    },
  });
  const deferral = { ok: false, reason: "temporarily_unavailable", retryAfterMs: 1234 } as const;

  for (const retries of [0, 3, 100]) {
    assert.deepEqual(policy.decide(deferral, retries), {
      action: "defer",
      retryAfterMs: 1234,
      failure: deferral,
    });
  }

  const rejection = {
    ok: false,
    reason: "permanently_exceeds_capacity",
    constraint: "tokens_per_minute",
    requested: 10,
    limit: 5,
  } as const;
  const result = policy.decide(rejection, 100);

  assert.deepEqual(result, { action: "stop", reason: "permanent_capacity", failure: rejection });
  assert.strictEqual(result.failure, rejection);
});

test("validates configuration and retry counts as safe integers", () => {
  for (const [field, values] of [
    ["maxRetries", [-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, "3", null]],
    ["baseDelayMs", [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]],
    ["maxDelayMs", [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]],
  ] as const) {
    for (const value of values) {
      const config = { ...DEFAULT_EMBEDDING_RETRY_CONFIG };

      Reflect.set(config, field, value);
      assert.throws(() => createEmbeddingRetryPolicy({ config }), new RegExp(field));
    }
  }

  assert.throws(
    () => createEmbeddingRetryPolicy({ config: { baseDelayMs: 20, maxDelayMs: 19 } }),
    /maxDelayMs/,
  );
  assert.throws(() => Reflect.apply(createEmbeddingRetryPolicy, undefined, [null]), /options/);
  assert.throws(
    () => Reflect.apply(createEmbeddingRetryPolicy, undefined, [{ config: null }]),
    /config/,
  );
  assert.throws(
    () => Reflect.apply(createEmbeddingRetryPolicy, undefined, [{ random: 1 }]),
    /random/,
  );
  const policy = createEmbeddingRetryPolicy();

  for (const value of [-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, "0", null]) {
    assert.throws(() => Reflect.apply(policy.decide, undefined, [failure(), value]), /retriesUsed/);
  }

  assert.throws(() => Reflect.apply(policy.decide, undefined, [{ ok: true }, 0]), /unsuccessful/);
});

test("rejects invalid random values only when an actual retry is considered", () => {
  for (const value of [NaN, Infinity, -1, -0.01, 1, 1.1, "0.5", null]) {
    const policy = createEmbeddingRetryPolicy({ random: () => value as number });

    assert.throws(() => policy.decide(failure(), 0), /random/);
    assert.equal(policy.decide(failure("invalid_input"), 0).action, "stop");
    assert.equal(policy.decide(failure(), 3).action, "stop");
  }
});

test("avoids overflow at large retry counts and clamps exponential growth before sampling", () => {
  const policy = createEmbeddingRetryPolicy({
    config: {
      maxRetries: Number.MAX_SAFE_INTEGER,
      baseDelayMs: 1,
      maxDelayMs: Number.MAX_SAFE_INTEGER,
    },
    random: () => 0.5,
  });
  const result = policy.decide(failure(), Number.MAX_SAFE_INTEGER - 1);

  assert.equal(result.action, "retry");
  if (result.action === "retry") {
    assert.equal(result.delayMs, Math.floor(Number.MAX_SAFE_INTEGER * 0.5));
  }

  const odd = createEmbeddingRetryPolicy({
    config: { maxRetries: 10, baseDelayMs: 3, maxDelayMs: 5 },
    random: () => 0.9999,
  });

  assert.equal(odd.decide(failure(), 10).action, "stop");
  const retry = odd.decide(failure(), 1);

  assert.deepEqual(retry, { action: "retry", delayMs: 4, failure: failure() });
});

test("does not mutate config and rejects unsafe provider retry metadata", () => {
  const config = Object.freeze({
    maxRetries: 1,
    baseDelayMs: 10,
    maxDelayMs: 20,
  } satisfies EmbeddingRetryConfig);
  const policy = createEmbeddingRetryPolicy({ config, random: () => 0 });

  assert.equal(policy.decide(failure(), 0).action, "retry");
  assert.deepEqual(config, { maxRetries: 1, baseDelayMs: 10, maxDelayMs: 20 });
  for (const value of [-1, 1.5, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(
      () => policy.decide(failure("network_error", undefined, value), 0),
      /retryAfterMs/,
    );
  }
});

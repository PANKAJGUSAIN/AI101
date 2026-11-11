import assert from "node:assert/strict";
import { test } from "node:test";

import { config } from "../src/config/env";
import { createEmbeddingService, generateEmbedding } from "../src/services/rag";

import type { TestContext } from "node:test";
import type { EmbeddingDependencies, EmbeddingResult } from "../src/services/rag";

const text = "  Synthetic input: héllo 🌍\r\n\tsecond line\n ";
const key = "sensitive-test-key";
const vector = () =>
  Array.from({ length: 768 }, (_, index) => {
    if (index === 0) {
      return 0.25;
    }

    return index === 767 ? -0.5 : 0;
  });
const response = (values: unknown = vector()) => Response.json({ embedding: { values } });

function service(
  fetch: EmbeddingDependencies["fetch"],
  overrides: Partial<EmbeddingDependencies> = {},
) {
  return createEmbeddingService({ fetch, getApiKey: () => key, logError: () => {}, ...overrides });
}

function failure(result: EmbeddingResult, reason: string, statusCode: number) {
  assert.equal(result.ok, false);
  if (result.ok) {
    return;
  }

  assert.equal(result.reason, reason);
  assert.equal(result.statusCode, statusCode);
  assert.equal(typeof result.message, "string");
  assert.equal(result.message.includes(key), false);
  assert.equal(result.message.includes("sensitive"), false);
}

function fetchMock(t: TestContext, handler: EmbeddingDependencies["fetch"]) {
  return t.mock.fn(handler);
}

test("generates one embedding using the official endpoint and preserves input and vector values", async (t) => {
  const expected = vector();
  let received: { url: string | URL | Request; init?: RequestInit } | undefined;
  const fetch = fetchMock(t, async (url, init) => {
    received = { url, init };

    return response(expected);
  });
  const result = await service(fetch)(text);

  assert.deepEqual(result, { ok: true, data: { embedding: expected } });
  assert.equal(fetch.mock.callCount(), 1);
  assert.ok(received?.init);
  assert.equal(
    received.url,
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2:embedContent",
  );
  assert.equal(received.init.method, "POST");
  assert.deepEqual(received.init.headers, {
    "Content-Type": "application/json",
    "x-goog-api-key": key,
  });
  assert.deepEqual(JSON.parse(String(received.init.body)), {
    model: "models/gemini-embedding-2",
    content: { parts: [{ text }] },
    outputDimensionality: 768,
  });
  assert.ok(received.init.signal instanceof AbortSignal);
  assert.equal(received.init.signal.aborted, false);
  assert.equal(String(received.init.body).includes(key), false);
  assert.equal(String(received.url).includes(key), false);
});

test("supports an isolated service and a public default service", async (t) => {
  assert.equal(typeof generateEmbedding, "function");
  const fetch = fetchMock(t, async () => response());
  const getApiKey = t.mock.fn(() => key);

  assert.equal((await service(fetch, { getApiKey })("synthetic")).ok, true);
  assert.equal(getApiKey.mock.callCount(), 1);
});

test("the public default service uses the configured key and native fetch", async (t) => {
  const original = config.geminiApiKey;

  t.after(() => {
    config.geminiApiKey = original;
  });
  const fetch = t.mock.method(global, "fetch", async () => response());

  config.geminiApiKey = undefined;
  failure(await generateEmbedding(text), "configuration_error", 500);
  assert.equal(fetch.mock.callCount(), 0);
  config.geminiApiKey = key;
  assert.equal((await generateEmbedding(text)).ok, true);
  assert.equal(fetch.mock.callCount(), 1);
  assert.deepEqual(fetch.mock.calls[0].arguments[1]?.headers, {
    "Content-Type": "application/json",
    "x-goog-api-key": key,
  });
});

test("rejects empty and whitespace-only input before reading configuration or making a request", async (t) => {
  const fetch = fetchMock(t, async () => response());
  const getApiKey = t.mock.fn(() => undefined);

  for (const input of ["", " ", "\t\n\r", "\u00a0\u2003"]) {
    failure(await service(fetch, { getApiKey })(input), "invalid_input", 400);
  }

  assert.equal(getApiKey.mock.callCount(), 0);
  assert.equal(fetch.mock.callCount(), 0);
});

test("reports missing and blank configuration without making a request", async (t) => {
  const fetch = fetchMock(t, async () => response());

  for (const value of [undefined, "", " \t\n"]) {
    failure(await service(fetch, { getApiKey: () => value })(text), "configuration_error", 500);
  }

  assert.equal(fetch.mock.callCount(), 0);
});

test("rejects incorrect dimensions, invalid vector values and zero vectors", async (t) => {
  const valid = vector();
  const invalid: unknown[] = [
    valid.slice(1),
    [...valid, 0],
    [],
    null,
    "vector",
    {},
    valid.map((value, index) => (index === 5 ? "0.5" : value)),
    valid.map((value, index) => (index === 5 ? null : value)),
    valid.map((value, index) => (index === 5 ? Number.NaN : value)),
    valid.map((value, index) => (index === 5 ? Infinity : value)),
    valid.map((value, index) => (index === 5 ? -Infinity : value)),
    Array.from({ length: 768 }, () => 0),
    Array(768),
  ];

  for (const values of invalid) {
    const fetch = fetchMock(t, async () => {
      const result = new Response();

      result.json = async () => ({ embedding: { values } });

      return result;
    });

    failure(await service(fetch)(text), "invalid_response", 502);
  }

  for (const value of [Number.MIN_VALUE, -Number.MIN_VALUE]) {
    const values = valid.map((entry, index) => (index === 0 ? value : entry));

    assert.deepEqual(await service(async () => response(values))(text), {
      ok: true,
      data: { embedding: values },
    });
  }
});

test("rejects malformed and unexpected response shapes and invalid JSON", async (t) => {
  for (const payload of [
    null,
    [],
    {},
    { embedding: null },
    { embedding: [] },
    { embedding: {} },
    { embedding: { values: null } },
    { embeddings: [{ values: vector() }] },
  ]) {
    const fetch = fetchMock(t, async () => Response.json(payload));

    failure(await service(fetch)(text), "invalid_response", 502);
  }

  const malformed = service(async () => new Response("sensitive provider body", { status: 200 }));

  failure(await malformed(text), "invalid_response", 502);
  const brokenBody = service(async () => {
    const result = new Response();

    result.json = async () => {
      throw new Error("sensitive provider body");
    };

    return result;
  });

  failure(await brokenBody(text), "invalid_response", 502);
});

test("distinguishes authentication, rate limits and other provider failures without exposing bodies", async (t) => {
  for (const [status, reason, expectedStatus] of [
    [401, "authentication_failed", 401],
    [403, "authentication_failed", 403],
    [429, "rate_limited", 429],
    [400, "provider_failure", 502],
    [404, "provider_failure", 502],
    [500, "provider_failure", 502],
    [503, "provider_failure", 502],
  ] as const) {
    const fetch = fetchMock(t, async () => {
      const result = new Response(null, { status });

      result.json = () => {
        throw new Error("sensitive provider body must not be read");
      };

      return result;
    });
    const log = t.mock.fn();
    const result = await service(fetch, { logError: log })(text);

    failure(result, reason, expectedStatus);
    assert.equal(fetch.mock.callCount(), 1);
    assert.equal(log.mock.callCount(), reason === "provider_failure" ? 1 : 0);
    if (reason === "provider_failure") {
      assert.deepEqual(log.mock.calls[0].arguments, [
        "Gemini embedding request failed. Please try again later.",
        { reason, statusCode: 502 },
      ]);
    }
  }
});

test("distinguishes fetch network failures and only logs safe context", async (t) => {
  const fetch = fetchMock(t, async () => {
    throw new Error(`sensitive ${key} ${text}`);
  });
  const log = t.mock.fn();
  const result = await service(fetch, { logError: log })(text);

  failure(result, "network_error", 502);
  assert.equal(fetch.mock.callCount(), 1);
  assert.deepEqual(log.mock.calls[0].arguments, [
    "Unable to reach the Gemini embedding API. Please try again later.",
    { reason: "network_error", statusCode: 502 },
  ]);
});

test("defaults to 30 seconds and clears the timer after success", async (t) => {
  const set = t.mock.method(global, "setTimeout");
  const clear = t.mock.method(global, "clearTimeout");
  const result = await service(async () => response())(text);

  assert.equal(result.ok, true);
  assert.equal(set.mock.calls[0].arguments[1], 30_000);
  assert.equal(clear.mock.calls[0].arguments[0], set.mock.calls[0].result);
});

for (const phase of ["fetch", "body", "fetch ignoring abort"] as const) {
  test(`handles timeout during ${phase} with one safe log and aborts the request`, async (t) => {
    let signal: AbortSignal | null | undefined;
    const log = t.mock.fn();
    const fetch = fetchMock(t, async (_url, init) => {
      signal = init?.signal;
      if (phase === "fetch ignoring abort") {
        return new Promise<Response>(() => {});
      }

      if (phase === "fetch") {
        return new Promise<Response>((_resolve, reject) => {
          signal?.addEventListener("abort", () => reject(new Error("sensitive network error")), {
            once: true,
          });
        });
      }

      const result = new Response();

      result.json = () =>
        new Promise<never>((_resolve, reject) => {
          signal?.addEventListener("abort", () => reject(new Error("sensitive provider body")), {
            once: true,
          });
        });

      return result;
    });
    const result = await service(fetch, { timeoutMs: 15, logError: log })(text);

    failure(result, "timeout", 504);
    assert.equal(signal?.aborted, true);
    assert.equal(fetch.mock.callCount(), 1);
    assert.equal(log.mock.callCount(), 1);
    assert.deepEqual(log.mock.calls[0].arguments, [
      "Gemini embedding request timed out. Please try again later.",
      { reason: "timeout", statusCode: 504 },
    ]);
  });
}

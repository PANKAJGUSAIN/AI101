import assert from "node:assert/strict";
import { test } from "node:test";

import { config } from "../src/config/env";
import {
  createBatchEmbeddingService,
  estimateTokenCount,
  generateBatchEmbeddings,
} from "../src/services/rag";

import type { TestContext } from "node:test";
import type {
  BatchEmbeddingDependencies,
  BatchEmbeddingResult,
  EmbeddingBatch,
} from "../src/services/rag";

const key = "sensitive-test-key";
const vector = (value = 0.25) =>
  Array.from({ length: 768 }, (_, index) => (index === 0 ? value : 0));

function batch(
  texts: string[] = ["first", "second"],
  indexes = texts.map((_, index) => index),
): EmbeddingBatch {
  const inputs = texts.map((text, position) => ({
    inputIndex: indexes[position],
    text,
    estimatedTokens: estimateTokenCount(text),
  }));

  return {
    inputs,
    totalEstimatedTokens: inputs.reduce((total, input) => total + input.estimatedTokens, 0),
  };
}

function payload(value: unknown): Response {
  const response = new Response();

  response.json = async () => value;

  return response;
}

function response(...vectors: unknown[]): Response {
  return payload({ embeddings: vectors.map((values) => ({ values })) });
}

function fetchMock(t: TestContext, handler: BatchEmbeddingDependencies["fetch"]) {
  return t.mock.fn(handler);
}

function service(
  fetch: BatchEmbeddingDependencies["fetch"],
  overrides: Partial<BatchEmbeddingDependencies> = {},
) {
  return createBatchEmbeddingService({
    fetch,
    getApiKey: () => key,
    logError: () => {},
    ...overrides,
  });
}

function failure(result: BatchEmbeddingResult, reason: string, statusCode: number) {
  assert.equal(result.ok, false);
  if (result.ok) {
    return;
  }

  assert.equal(result.reason, reason);
  assert.equal(result.statusCode, statusCode);
  assert.equal(typeof result.message, "string");
  assert.equal(result.message.includes(key), false);
  assert.equal(result.message.includes("sensitive"), false);
  assert.equal("data" in result, false);
}

test("generates multiple embeddings and preserves formatted text, submission order and original indexes", async (t) => {
  const texts = ["  title: synthetic | text: héllo 🌍\r\n ", "cart", "date"];
  const indexes = [8, 2, 91];
  const expected = [vector(0.25), vector(-0.5), vector(0.75)];
  let received: { url: string | URL | Request; init?: RequestInit } | undefined;
  const fetch = fetchMock(t, async (url, init) => {
    received = { url, init };

    return response(...expected);
  });
  const result = await service(fetch)(batch(texts, indexes));

  assert.deepEqual(result, {
    ok: true,
    data: {
      embeddings: indexes.map((inputIndex, position) => ({
        inputIndex,
        embedding: expected[position],
      })),
    },
  });
  assert.equal(fetch.mock.callCount(), 1);
  assert.ok(received?.init);
  assert.equal(
    received.url,
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2:batchEmbedContents",
  );
  assert.equal(received.init.method, "POST");
  assert.deepEqual(received.init.headers, {
    "Content-Type": "application/json",
    "x-goog-api-key": key,
  });
  assert.deepEqual(JSON.parse(String(received.init.body)), {
    requests: texts.map((text) => ({
      model: "models/gemini-embedding-2",
      content: { parts: [{ text }] },
      embedContentConfig: { outputDimensionality: 768 },
    })),
  });
  assert.ok(received.init.signal instanceof AbortSignal);
  assert.equal(received.init.signal.aborted, false);
  assert.equal(String(received.init.body).includes(key), false);
  assert.equal(String(received.url).includes(key), false);
});

test("accepts single inputs and safe indexes including zero and the maximum safe integer", async (t) => {
  const fetch = fetchMock(t, async () => response(vector()));

  for (const inputIndex of [0, Number.MAX_SAFE_INTEGER]) {
    assert.deepEqual(await service(fetch)(batch(["x"], [inputIndex])), {
      ok: true,
      data: { embeddings: [{ inputIndex, embedding: vector() }] },
    });
  }

  assert.equal(fetch.mock.callCount(), 2);
});

test("snapshots validated inputs before sending and mapping an in-flight response", async (t) => {
  for (const mutation of ["replace", "reorder", "truncate"] as const) {
    const value = batch(["first", "second"], [8, 2]);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let request: unknown;
    const fetch = fetchMock(t, async (_url, init) => {
      request = JSON.parse(String(init?.body));
      await gate;

      return response(vector(0.25), vector(-0.5));
    });
    const pending = service(fetch)(value);

    assert.deepEqual(request, {
      requests: ["first", "second"].map((text) => ({
        model: "models/gemini-embedding-2",
        content: { parts: [{ text }] },
        embedContentConfig: { outputDimensionality: 768 },
      })),
    });
    if (mutation === "replace") {
      value.inputs[0].inputIndex = 99;
      value.inputs[0].text = "changed";
      value.inputs[1] = { inputIndex: 88, text: "replaced", estimatedTokens: 8 };
    } else if (mutation === "reorder") {
      value.inputs.reverse();
    } else {
      value.inputs.splice(0);
    }

    release();
    assert.deepEqual(await pending, {
      ok: true,
      data: {
        embeddings: [
          { inputIndex: 8, embedding: vector(0.25) },
          { inputIndex: 2, embedding: vector(-0.5) },
        ],
      },
    });
  }
});

test("validates response cardinality against the snapshot if the caller empties inputs during body parsing", async (t) => {
  const value = batch(["first", "second"], [8, 2]);
  const fetch = fetchMock(t, async () => {
    const result = new Response();

    result.json = async () => {
      value.inputs.splice(0);

      return { embeddings: [{ values: vector() }] };
    };

    return result;
  });

  failure(await service(fetch)(value), "invalid_response", 502);
});

test("rejects empty and malformed batches before reading the key or making a request", async (t) => {
  const fetch = fetchMock(t, async () => response(vector()));
  const getApiKey = t.mock.fn(() => key);
  const invalid: unknown[] = [
    null,
    undefined,
    [],
    {},
    { inputs: null, totalEstimatedTokens: 1 },
    { inputs: {}, totalEstimatedTokens: 1 },
    { inputs: [], totalEstimatedTokens: 0 },
    { inputs: [null], totalEstimatedTokens: 1 },
    { inputs: [{}], totalEstimatedTokens: 1 },
    { inputs: [{ inputIndex: 0, text: "x", estimatedTokens: 1 }] },
    { inputs: [{ inputIndex: 0, text: "x", estimatedTokens: 1 }], totalEstimatedTokens: "1" },
    { inputs: [{ inputIndex: 0, text: "x", estimatedTokens: 1 }], totalEstimatedTokens: NaN },
  ];

  for (const value of invalid) {
    const result = await Reflect.apply(service(fetch, { getApiKey }), undefined, [value]);

    failure(result, "invalid_input", 400);
  }

  assert.equal(getApiKey.mock.callCount(), 0);
  assert.equal(fetch.mock.callCount(), 0);
});

test("rejects duplicate indexes and invalid indexes without fetching", async (t) => {
  const fetch = fetchMock(t, async () => response(vector(), vector()));

  for (const index of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1, NaN, Infinity, "0", null, undefined]) {
    const value = batch(["x", "y"]);

    Reflect.set(value.inputs[0], "inputIndex", index);
    failure(await service(fetch)(value), "invalid_input", 400);
  }

  failure(await service(fetch)(batch(["x", "y"], [3, 3])), "invalid_input", 400);
  assert.equal(fetch.mock.callCount(), 0);
});

test("rejects empty, whitespace-only and non-string input text", async (t) => {
  const fetch = fetchMock(t, async () => response(vector()));

  for (const text of ["", " \t\n", "\u00a0\u2003", null, undefined, 1, {}, []]) {
    const value = batch(["x"]);

    Reflect.set(value.inputs[0], "text", text);
    failure(await service(fetch)(value), "invalid_input", 400);
  }

  assert.equal(fetch.mock.callCount(), 0);
});

test("recomputes token counts and rejects incorrect input or batch metadata", async (t) => {
  const fetch = fetchMock(t, async () => response(vector(), vector()));

  for (const tokens of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, NaN, "5", null, undefined, 4, 6]) {
    const value = batch(["first", "second"]);

    Reflect.set(value.inputs[0], "estimatedTokens", tokens);
    failure(await service(fetch)(value), "invalid_input", 400);
  }

  for (const tokens of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, 10, 12]) {
    const value = batch(["first", "second"]);

    Reflect.set(value, "totalEstimatedTokens", tokens);
    failure(await service(fetch)(value), "invalid_input", 400);
  }

  const unicode = batch(["é😀"]);

  assert.equal(unicode.inputs[0].estimatedTokens, 6);
  assert.equal((await service(async () => response(vector()))(unicode)).ok, true);
  assert.equal(fetch.mock.callCount(), 0);
});

test("enforces application budgets including exact boundaries and overflow safety", async (t) => {
  const fetch = fetchMock(t, async (_url, init) => {
    const payload = JSON.parse(String(init?.body));

    return response(...payload.requests.map(() => vector()));
  });
  const limits = { maxTokensPerInput: 4, maxTokensPerBatch: 4, maxInputsPerBatch: 2 };

  failure(await service(fetch, { batchConfig: limits })(batch(["abcde"])), "invalid_input", 400);
  failure(
    await service(fetch, { batchConfig: limits })(batch(["abc", "de"])),
    "invalid_input",
    400,
  );
  failure(
    await service(fetch, { batchConfig: { maxInputsPerBatch: 1 } })(batch(["a", "b"])),
    "invalid_input",
    400,
  );
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal((await service(fetch, { batchConfig: limits })(batch(["ab", "cd"]))).ok, true);
  assert.equal((await service(fetch, { batchConfig: limits })(batch(["abcd"]))).ok, true);

  failure(await service(fetch)(batch(["a".repeat(8001)])), "invalid_input", 400);
  failure(await service(fetch)(batch(["a".repeat(6000), "b".repeat(5000)])), "invalid_input", 400);
  failure(await service(fetch)(batch(Array.from({ length: 21 }, () => "x"))), "invalid_input", 400);
  assert.equal(fetch.mock.callCount(), 2);
});

test("validates batch configuration as a configuration failure without fetching", async (t) => {
  const fetch = fetchMock(t, async () => response(vector()));

  for (const field of ["maxTokensPerInput", "maxTokensPerBatch", "maxInputsPerBatch"] as const) {
    for (const value of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, NaN, "2", null]) {
      const batchConfig = { maxTokensPerInput: 4, maxTokensPerBatch: 4, maxInputsPerBatch: 2 };

      Reflect.set(batchConfig, field, value);
      failure(await service(fetch, { batchConfig })(batch(["x"])), "configuration_error", 500);
    }
  }

  assert.equal(fetch.mock.callCount(), 0);
});

test("reports missing API key without making a request and supports the default service", async (t) => {
  const fetch = fetchMock(t, async () => response(vector()));

  for (const value of [undefined, "", " \t\n"]) {
    failure(
      await service(fetch, { getApiKey: () => value })(batch(["x"])),
      "configuration_error",
      500,
    );
  }

  assert.equal(fetch.mock.callCount(), 0);
  const original = config.geminiApiKey;

  t.after(() => {
    config.geminiApiKey = original;
  });
  const globalFetch = t.mock.method(global, "fetch", async () => response(vector()));

  config.geminiApiKey = undefined;
  failure(await generateBatchEmbeddings(batch(["x"])), "configuration_error", 500);
  config.geminiApiKey = key;
  assert.equal((await generateBatchEmbeddings(batch(["x"]))).ok, true);
  assert.equal(globalFetch.mock.callCount(), 1);
});

test("distinguishes authentication, rate limits and provider failures without reading raw bodies", async (t) => {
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
        throw new Error(`sensitive provider body ${key}`);
      };

      return result;
    });
    const log = t.mock.fn();

    failure(await service(fetch, { logError: log })(batch(["x"])), reason, expectedStatus);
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

test("distinguishes network failures and only logs safe diagnostics", async (t) => {
  const fetch = fetchMock(t, async () => {
    throw new Error(`sensitive ${key} source code`);
  });
  const log = t.mock.fn();

  failure(
    await service(fetch, { logError: log })(batch(["sensitive source"])),
    "network_error",
    502,
  );
  assert.equal(fetch.mock.callCount(), 1);
  assert.deepEqual(log.mock.calls[0].arguments, [
    "Unable to reach the Gemini embedding API. Please try again later.",
    { reason: "network_error", statusCode: 502 },
  ]);
});

test("rejects malformed JSON and invalid response shapes without exposing raw bodies", async (t) => {
  const log = t.mock.fn();

  for (const value of [
    null,
    [],
    {},
    { embeddings: null },
    { embeddings: {} },
    { embedding: { values: vector() } },
  ]) {
    failure(
      await service(async () => payload(value), { logError: log })(batch(["x"])),
      "invalid_response",
      502,
    );
  }

  failure(
    await service(async () => new Response(`sensitive provider body ${key}`), { logError: log })(
      batch(["x"]),
    ),
    "invalid_response",
    502,
  );
  failure(
    await service(
      async () => {
        const result = new Response();

        result.json = async () => {
          throw new Error(`sensitive provider body ${key}`);
        };

        return result;
      },
      { logError: log },
    )(batch(["x"])),
    "invalid_response",
    502,
  );
  for (const call of log.mock.calls) {
    assert.deepEqual(call.arguments, [
      "Gemini embedding API returned an invalid response.",
      { reason: "invalid_response", statusCode: 502 },
    ]);
  }
});

test("requires exactly one vector per input and rejects any invalid vector all-or-nothing", async () => {
  for (const value of [[], [vector()], [vector(), vector(), vector()]]) {
    failure(await service(async () => response(...value))(batch()), "invalid_response", 502);
  }

  const invalid: unknown[] = [
    null,
    {},
    { values: null },
    { values: "vector" },
    { values: [] },
    { values: vector().slice(1) },
    { values: [...vector(), 0] },
    { values: Array(768) },
    { values: vector().map((value, index) => (index === 3 ? "0.5" : value)) },
    { values: vector().map((value, index) => (index === 3 ? null : value)) },
    { values: vector().map((value, index) => (index === 3 ? NaN : value)) },
    { values: vector().map((value, index) => (index === 3 ? Infinity : value)) },
    { values: vector().map((value, index) => (index === 3 ? -Infinity : value)) },
    { values: Array.from({ length: 768 }, () => 0) },
  ];

  for (const entry of invalid) {
    failure(
      await service(async () => payload({ embeddings: [{ values: vector() }, entry] }))(batch()),
      "invalid_response",
      502,
    );
  }

  const tiny = vector(Number.MIN_VALUE);

  assert.deepEqual(await service(async () => response(tiny))(batch(["x"])), {
    ok: true,
    data: { embeddings: [{ inputIndex: 0, embedding: tiny }] },
  });
});

test("defaults to 30 seconds and clears the timeout after success", async (t) => {
  const set = t.mock.method(global, "setTimeout");
  const clear = t.mock.method(global, "clearTimeout");

  assert.equal((await service(async () => response(vector()))(batch(["x"]))).ok, true);
  assert.equal(set.mock.calls[0].arguments[1], 30_000);
  assert.equal(clear.mock.calls[0].arguments[0], set.mock.calls[0].result);
});

for (const phase of ["fetch", "body", "fetch ignoring abort"] as const) {
  test(`covers timeouts during ${phase} with one safe log and aborts the request`, async (t) => {
    let signal: AbortSignal | null | undefined;
    const log = t.mock.fn();
    const fetch = fetchMock(t, async (_url, init) => {
      signal = init?.signal;
      if (phase === "fetch ignoring abort") {
        return new Promise<Response>(() => {});
      }

      if (phase === "fetch") {
        return new Promise<Response>((_resolve, reject) => {
          signal?.addEventListener("abort", () => reject(new Error("sensitive network failure")), {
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

    failure(await service(fetch, { timeoutMs: 15, logError: log })(batch(["x"])), "timeout", 504);
    assert.equal(signal?.aborted, true);
    assert.equal(fetch.mock.callCount(), 1);
    assert.equal(log.mock.callCount(), 1);
    assert.deepEqual(log.mock.calls[0].arguments, [
      "Gemini embedding request timed out. Please try again later.",
      { reason: "timeout", statusCode: 504 },
    ]);
  });
}

test("does not mutate a frozen batch or its inputs", async () => {
  const value = batch(["a", "b"], [5, 1]);
  const original = structuredClone(value);

  for (const input of value.inputs) {
    Object.freeze(input);
  }

  Object.freeze(value.inputs);
  Object.freeze(value);
  assert.equal((await service(async () => response(vector(), vector()))(value)).ok, true);
  assert.deepEqual(value, original);
});

import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";

import type { TestContext } from "node:test";
import type {
  RepositoryIndexingEvent,
  RepositoryIndexingState,
} from "../src/services/repositories";

process.env.SUPABASE_URL = "https://example.supabase.co";
process.env.SUPABASE_SECRET_KEY = "synthetic-test-secret";

const storePath = require.resolve("../src/services/repositories/store");
const store = require(storePath) as typeof import("../src/services/repositories/store");
const storeModule = require.cache[storePath];

assert.ok(storeModule);
let lookupOverride: typeof store.getRepositoryFromDatabase | undefined;

storeModule.exports = {
  ...store,
  getRepositoryFromDatabase: (id: string) =>
    lookupOverride ? lookupOverride(id) : store.getRepositoryFromDatabase(id),
};

const { app } = require("../src/app") as typeof import("../src/app");
const { claimRepositoryIndexing, updateRepositoryIndexing } =
  require("../src/services/repositories/store") as typeof import("../src/services/repositories/store");
const { openRepositoryIndexingEvents } =
  require("../src/services/repositories/service") as typeof import("../src/services/repositories/service");
const { publishRepositoryIndexingState, subscribeRepositoryIndexing } =
  require("../src/services/repositories/indexing-events") as typeof import("../src/services/repositories/indexing-events");

const nativeFetch = global.fetch;
const nativeSetInterval = global.setInterval;
const nativeSetTimeout = global.setTimeout;
const firstId = "123e4567-e89b-42d3-a456-426614174000";
const secondId = "223e4567-e89b-42d3-a456-426614174000";

function state(
  repositoryId = firstId,
  overrides: Partial<RepositoryIndexingState> = {},
): RepositoryIndexingEvent {
  return {
    repositoryId,
    indexingStatus: "pending",
    indexingStage: "pending",
    indexingProgress: 0,
    indexingError: null,
    ...overrides,
  };
}

function row(repositoryId = firstId, indexing = state(repositoryId)): Record<string, unknown> {
  return {
    repository_id: repositoryId,
    owner: "owner",
    name: "repo",
    repository_url: "https://github.com/owner/repo",
    created_at: "2026-01-01T00:00:00.000Z",
    status: "completed",
    current_stage: "completed",
    progress: 100,
    repository_metadata: null,
    tree_sha: null,
    tree_truncated: false,
    error: null,
    indexing_status: indexing.indexingStatus,
    indexing_stage: indexing.indexingStage,
    indexing_progress: indexing.indexingProgress,
    indexing_error: indexing.indexingError,
  };
}

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function mockDatabase(
  t: TestContext,
  handler: (url: URL, init?: RequestInit) => Promise<Response>,
) {
  t.mock.method(global, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
    );

    return handler(url, init);
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });

  return { promise, resolve, reject };
}

async function server(t: TestContext): Promise<string> {
  const instance = app.listen(0, "127.0.0.1");

  t.after(
    () =>
      new Promise<void>((resolve, reject) => {
        instance.close((error) => (error ? reject(error) : resolve()));
      }),
  );
  await once(instance, "listening");
  const address = instance.address();

  assert.ok(address && typeof address !== "string");

  return `http://127.0.0.1:${address.port}/api/repositories`;
}

async function frame(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  text = "",
): Promise<{ text: string; rest: string }> {
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    while (!text.includes("\n\n")) {
      const next = await Promise.race([
        reader.read(),
        new Promise<never>((_resolve, reject) => {
          timer = nativeSetTimeout(() => reject(new Error("SSE frame timed out")), 2000);
        }),
      ]);

      if (timer) {
        clearTimeout(timer);
      }

      if (next.done) {
        throw new Error("SSE connection ended before a frame");
      }

      text += new TextDecoder().decode(next.value);
    }

    const end = text.indexOf("\n\n") + 2;

    return { text: text.slice(0, end), rest: text.slice(end) };
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

test("delivers persisted initial state and subsequent updates only to the matching repository", async (t) => {
  mockDatabase(t, async (url) => {
    const id = String(url.searchParams.get("repository_id")).slice(3);

    return json([row(id)]);
  });
  const first: RepositoryIndexingEvent[] = [];
  const second: RepositoryIndexingEvent[] = [];
  const a = await openRepositoryIndexingEvents(firstId, (event) => first.push(event));
  const b = await openRepositoryIndexingEvents(secondId, (event) => second.push(event));

  assert.ok(a.ok && b.ok);
  if (!a.ok || !b.ok) {
    return;
  }

  assert.deepEqual(first, [state(firstId)]);
  assert.deepEqual(second, [state(secondId)]);
  publishRepositoryIndexingState(
    firstId,
    state(firstId, {
      indexingStatus: "indexing",
      indexingStage: "processing_files",
      indexingProgress: 30,
    }),
  );
  assert.equal(first.length, 2);
  assert.equal(second.length, 1);
  a.unsubscribe();
  b.unsubscribe();
});

test("buffers updates during initial database retrieval and ignores stale updates", async (t) => {
  const started = deferred<void>();
  const gate = deferred<Response>();

  mockDatabase(t, async () => {
    started.resolve();

    return gate.promise;
  });
  const events: RepositoryIndexingEvent[] = [];
  const pending = openRepositoryIndexingEvents(firstId, (event) => events.push(event));

  await started.promise;
  publishRepositoryIndexingState(
    firstId,
    state(firstId, {
      indexingStatus: "indexing",
      indexingStage: "processing_files",
      indexingProgress: 30,
    }),
  );
  gate.resolve(json([row(firstId)]));
  const opened = await pending;

  assert.ok(opened.ok);
  if (!opened.ok) {
    return;
  }

  assert.deepEqual(
    events.map((event) => event.indexingProgress),
    [30],
  );
  publishRepositoryIndexingState(
    firstId,
    state(firstId, { indexingStatus: "pending", indexingStage: "pending", indexingProgress: 0 }),
  );
  publishRepositoryIndexingState(
    firstId,
    state(firstId, {
      indexingStatus: "indexing",
      indexingStage: "processing_files",
      indexingProgress: 30,
    }),
  );
  assert.deepEqual(
    events.map((event) => event.indexingProgress),
    [30],
  );
  publishRepositoryIndexingState(
    firstId,
    state(firstId, { indexingStatus: "failed", indexingStage: "failed", indexingProgress: 0 }),
  );
  assert.deepEqual(
    events.map((event) => event.indexingStatus),
    ["indexing", "failed"],
  );
  opened.unsubscribe();
});

test("removes an event subscription when a connection aborts during its initial lookup", async (t) => {
  const started = deferred<void>();
  const gate = deferred<Response>();

  mockDatabase(t, async () => {
    started.resolve();

    return gate.promise;
  });
  const controller = new AbortController();
  const events: RepositoryIndexingEvent[] = [];
  const pending = openRepositoryIndexingEvents(
    firstId,
    (event) => events.push(event),
    controller.signal,
  );

  await started.promise;
  controller.abort();
  publishRepositoryIndexingState(firstId, state(firstId, { indexingProgress: 30 }));
  gate.resolve(json([row(firstId)]));
  const opened = await pending;

  assert.ok(opened.ok);
  assert.equal(events.length, 0);
});

test("returns a safe 500 and cleans up when the initial database lookup unexpectedly throws", async (t) => {
  const diagnostics: unknown[][] = [];

  t.mock.method(console, "error", (...args: unknown[]) => {
    diagnostics.push(args);
  });
  const calls: string[] = [];

  lookupOverride = async (id) => {
    calls.push(id);
    throw new Error("sensitive lookup failure");
  };
  t.after(() => {
    lookupOverride = undefined;
  });
  const events: RepositoryIndexingEvent[] = [];

  assert.deepEqual(await openRepositoryIndexingEvents(firstId, (event) => events.push(event)), {
    ok: false,
    statusCode: 500,
    message: "Unable to retrieve repository. Please try again later.",
  });
  assert.deepEqual(calls, [firstId]);
  publishRepositoryIndexingState(firstId, state(firstId, { indexingProgress: 30 }));
  assert.deepEqual(events, []);
  assert.deepEqual(diagnostics, [
    ["Failed to open repository indexing events.", { repositoryId: firstId }],
  ]);
});

test("returns success if the connection aborts before an unexpected initial lookup rejection", async (t) => {
  const started = deferred<void>();
  const gate = deferred<never>();

  lookupOverride = () => {
    started.resolve();

    return gate.promise;
  };
  t.after(() => {
    lookupOverride = undefined;
  });
  const controller = new AbortController();
  const events: RepositoryIndexingEvent[] = [];
  const pending = openRepositoryIndexingEvents(
    firstId,
    (event) => events.push(event),
    controller.signal,
  );

  await started.promise;
  controller.abort();
  gate.reject(new Error("lookup rejected after abort"));

  const opened = await pending;

  assert.ok(opened.ok);
  if (!opened.ok) {
    return;
  }

  publishRepositoryIndexingState(firstId, state(firstId, { indexingProgress: 30 }));
  assert.deepEqual(events, []);
  opened.unsubscribe();
});

test("supports independent subscriptions, reconnection and idempotent cleanup", async (t) => {
  let current = state(firstId);

  mockDatabase(t, async () => json([row(firstId, current)]));
  const first: RepositoryIndexingEvent[] = [];
  const second: RepositoryIndexingEvent[] = [];
  const a = await openRepositoryIndexingEvents(firstId, (event) => first.push(event));
  const b = await openRepositoryIndexingEvents(firstId, (event) => second.push(event));

  assert.ok(a.ok && b.ok);
  if (!a.ok || !b.ok) {
    return;
  }

  current = state(firstId, {
    indexingStatus: "indexing",
    indexingStage: "generating_embeddings",
    indexingProgress: 70,
  });
  publishRepositoryIndexingState(firstId, current);
  assert.equal(first.length, 2);
  assert.equal(second.length, 2);
  a.unsubscribe();
  a.unsubscribe();
  const reconnected: RepositoryIndexingEvent[] = [];
  const c = await openRepositoryIndexingEvents(firstId, (event) => reconnected.push(event));

  assert.ok(c.ok);
  if (!c.ok) {
    return;
  }

  assert.deepEqual(reconnected, [current]);
  b.unsubscribe();
  c.unsubscribe();
});

test("isolates faulty subscribers from other clients and persisted updates", (t) => {
  t.mock.method(console, "error", () => {});
  const events: RepositoryIndexingEvent[] = [];
  const bad = subscribeRepositoryIndexing(firstId, () => {
    throw new Error("sensitive");
  });
  const good = subscribeRepositoryIndexing(firstId, ({ event }) => events.push(event));

  publishRepositoryIndexingState(firstId, state(firstId));
  assert.deepEqual(events, [state(firstId)]);
  bad();
  good();
});

test("emits claim and update events only after successful database persistence", async (t) => {
  const events: RepositoryIndexingEvent[] = [];
  const unsubscribe = subscribeRepositoryIndexing(firstId, ({ event }) => events.push(event));
  let fail = true;

  mockDatabase(t, async (url, init) => {
    assert.equal(init?.method, "PATCH");
    if (fail) {
      return json({ code: "XX000", message: "sensitive" }, 500);
    }

    if (url.searchParams.get("indexing_status") === "eq.pending") {
      return json({
        repository_id: firstId,
        indexing_status: "indexing",
        indexing_stage: "preparing_files",
        indexing_progress: 10,
        indexing_error: null,
      });
    }

    return json({
      repository_id: firstId,
      indexing_status: "indexing",
      indexing_stage: "processing_files",
      indexing_progress: 30,
      indexing_error: null,
    });
  });
  t.mock.method(console, "error", () => {});
  assert.equal((await claimRepositoryIndexing(firstId)).ok, false);
  assert.equal(
    await updateRepositoryIndexing(firstId, {
      indexingStatus: "indexing",
      indexingStage: "processing_files",
      indexingProgress: 30,
      indexingError: null,
    }),
    false,
  );
  assert.equal(events.length, 0);
  fail = false;
  assert.deepEqual(await claimRepositoryIndexing(firstId), { ok: true, claimed: true });
  assert.equal(
    await updateRepositoryIndexing(firstId, {
      indexingStatus: "indexing",
      indexingStage: "processing_files",
      indexingProgress: 30,
      indexingError: null,
    }),
    true,
  );
  assert.deepEqual(
    events.map((event) => event.indexingStage),
    ["preparing_files", "processing_files"],
  );
  unsubscribe();
});

test("SSE endpoint validates IDs, confirms repositories and returns JSON errors", async (t) => {
  const calls: string[] = [];

  mockDatabase(t, async (url) => {
    calls.push(url.pathname);

    return json([]);
  });
  const endpoint = await server(t);
  const invalid = await nativeFetch(`${endpoint}/invalid/indexing/events`);

  assert.equal(invalid.status, 400);
  assert.deepEqual(await invalid.json(), { message: "Repository ID must be a valid UUID." });
  assert.deepEqual(calls, []);
  const missing = await nativeFetch(`${endpoint}/${firstId}/indexing/events`);

  assert.equal(missing.status, 404);
  assert.deepEqual(await missing.json(), { message: "Repository was not found." });
});

test("SSE sends initial state, heartbeat comments and subsequent updates, then closes on terminal states", async (t) => {
  const current = state(firstId);

  mockDatabase(t, async () => json([row(firstId, current)]));
  let heartbeat: (() => void) | undefined;
  let cleared = 0;

  t.mock.method(global, "setInterval", (callback: () => void) => {
    heartbeat = callback;
    const timer = nativeSetInterval(() => {}, 60_000);

    timer.unref();

    return timer;
  });
  t.mock.method(global, "clearInterval", () => {
    cleared++;
  });
  const endpoint = await server(t);
  const response = await nativeFetch(`${endpoint}/${firstId}/indexing/events`);

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "text/event-stream; charset=utf-8");
  assert.equal(response.headers.get("cache-control"), "no-cache, no-transform");
  assert.equal(response.headers.get("connection"), "keep-alive");
  assert.equal(response.headers.get("x-accel-buffering"), "no");
  const reader = response.body?.getReader();

  assert.ok(reader);
  if (!reader) {
    return;
  }

  let next = await frame(reader);

  assert.deepEqual(next.text, `event: indexing-status\ndata: ${JSON.stringify(current)}\n\n`);
  assert.equal(typeof heartbeat, "function");
  heartbeat?.();
  next = await frame(reader, next.rest);
  assert.equal(next.text, ": heartbeat\n\n");
  publishRepositoryIndexingState(
    firstId,
    state(firstId, {
      indexingStatus: "indexing",
      indexingStage: "processing_files",
      indexingProgress: 30,
    }),
  );
  next = await frame(reader, next.rest);
  assert.ok(next.text.includes('"indexingProgress":30'));
  publishRepositoryIndexingState(
    firstId,
    state(firstId, {
      indexingStatus: "completed",
      indexingStage: "completed",
      indexingProgress: 100,
    }),
  );
  next = await frame(reader, next.rest);
  assert.ok(next.text.includes('"indexingStatus":"completed"'));
  assert.equal((await reader.read()).done, true);
  assert.ok(cleared >= 1);
});

test("terminal initial states close immediately and disconnected clients are cleaned up", async (t) => {
  let current = state(firstId, {
    indexingStatus: "partial",
    indexingStage: "partial",
    indexingProgress: 100,
  });

  mockDatabase(t, async () => json([row(firstId, current)]));
  let cleared = 0;

  t.mock.method(global, "setInterval", () => {
    const timer = nativeSetInterval(() => {}, 60_000);

    timer.unref();

    return timer;
  });
  t.mock.method(global, "clearInterval", () => {
    cleared++;
  });
  const endpoint = await server(t);

  for (const status of ["completed", "partial", "failed"] as const) {
    current = state(firstId, {
      indexingStatus: status,
      indexingStage: status,
      indexingProgress: 100,
    });
    const response = await nativeFetch(`${endpoint}/${firstId}/indexing/events`);
    const body = await response.text();

    assert.ok(body.includes(`"indexingStatus":"${status}"`));
  }

  current = state(firstId);
  const response = await nativeFetch(`${endpoint}/${firstId}/indexing/events`);
  const reader = response.body?.getReader();

  assert.ok(reader);
  if (!reader) {
    return;
  }

  await frame(reader);
  await reader.cancel();
  await new Promise<void>((resolve) => nativeSetTimeout(resolve, 10));
  assert.ok(cleared >= 4);
});

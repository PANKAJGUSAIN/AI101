import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";

import type { TestContext } from "node:test";

process.env.SUPABASE_URL = "https://example.supabase.co";
process.env.SUPABASE_SECRET_KEY = "synthetic-test-secret";

const storePath = require.resolve("../src/services/repositories/store");
const store = require(storePath) as typeof import("../src/services/repositories/store");
let unexpected = false;
const storeModule = require.cache[storePath];

assert.ok(storeModule);
storeModule.exports = {
  ...store,
  getRepositoryFromDatabase: (id: string) => {
    if (unexpected) {
      return Promise.reject(new Error("unexpected service failure"));
    }

    return store.getRepositoryFromDatabase(id);
  },
};

const { getRepositoryInitializationStatus } =
  require("../src/services/repositories/service") as typeof import("../src/services/repositories/service");
const { app } = require("../src/app") as typeof import("../src/app");
const nativeFetch = global.fetch;

const repositoryId = "123e4567-e89b-42d3-a456-426614174000";
const repositoryUrl = "https://github.com/owner/repo";
const metadata = {
  name: "repo",
  fullName: "owner/repo",
  description: null,
  defaultBranch: "main",
  language: "TypeScript",
  stargazersCount: 0,
  forksCount: 0,
  visibility: "public",
  htmlUrl: repositoryUrl,
};
const sensitiveMessage = "sensitive database detail synthetic-test-secret";

function databaseRow(
  status = "initializing",
  currentStage = "fetching_tree_sha",
  progress = 70,
): Record<string, unknown> {
  return {
    repository_id: repositoryId,
    owner: "owner",
    name: "repo",
    repository_url: repositoryUrl,
    created_at: "2026-01-01T00:00:00.000Z",
    status,
    current_stage: currentStage,
    progress,
    repository_metadata: metadata,
    tree_sha: null,
    tree_truncated: false,
    error: null,
  };
}

function file(path: string, type = "blob", size: number | null = null) {
  return { path, type, sha: `sha-${path}`, size };
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

type Options = {
  row?: Record<string, unknown>;
  missing?: boolean;
  metadataFailure?: boolean;
  files?: ReturnType<typeof file>[];
  fileFailureAt?: number;
};

function mockDatabase(t: TestContext, options: Options = {}) {
  const calls: { path: string; method: string | undefined; offset: number | null }[] = [];
  const diagnostics: unknown[][] = [];

  t.mock.method(console, "error", (...args: unknown[]) => {
    diagnostics.push(args);
  });
  t.mock.method(global, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
    );
    const offset = url.searchParams.has("offset") ? Number(url.searchParams.get("offset")) : null;

    calls.push({ path: url.pathname, method: init?.method, offset });
    assert.equal(url.hostname, "example.supabase.co");
    assert.equal(init?.method, "GET");
    assert.equal(url.searchParams.get("repository_id"), `eq.${repositoryId}`);
    if (url.pathname === "/rest/v1/repositories") {
      if (options.metadataFailure) {
        return json({ code: "XX000", message: sensitiveMessage }, 500);
      }

      return json(options.missing ? [] : [options.row ?? databaseRow()]);
    }

    assert.equal(url.pathname, "/rest/v1/repository_files");
    assert.equal(url.searchParams.get("select"), "path,type,sha,size");
    assert.equal(url.searchParams.get("order"), "path.asc");
    assert.equal(url.searchParams.get("limit"), "500");
    if (offset === options.fileFailureAt) {
      return json({ code: "XX000", message: sensitiveMessage }, 500);
    }

    const start = offset ?? 0;

    return json((options.files ?? []).slice(start, start + 500));
  });

  return { calls, diagnostics };
}

async function startServer(t: TestContext): Promise<string> {
  const server = app.listen(0, "127.0.0.1");

  t.after(
    () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  );
  await once(server, "listening");
  const address = server.address();

  assert.ok(address && typeof address !== "string");

  return `http://127.0.0.1:${address.port}/api/repositories`;
}

test("rejects invalid UUIDs before querying either database table", async (t) => {
  const { calls } = mockDatabase(t);

  for (const invalid of [
    "",
    "not-a-uuid",
    "123e4567-e89b-02d3-a456-426614174000",
    "123e4567-e89b-42d3-7456-426614174000",
  ]) {
    assert.deepEqual(await getRepositoryInitializationStatus(invalid), {
      ok: false,
      statusCode: 400,
      message: "Repository ID must be a valid UUID.",
    });
  }

  assert.deepEqual(calls, []);
});

test("accepts UUIDs case-insensitively and queries their canonical value", async (t) => {
  const { calls } = mockDatabase(t);
  const result = await getRepositoryInitializationStatus(repositoryId.toUpperCase());

  assert.ok(result.ok);
  assert.equal(result.data.repositoryId, repositoryId);
  assert.deepEqual(calls, [{ path: "/rest/v1/repositories", method: "GET", offset: null }]);
});

test("propagates repository not found and metadata lookup errors without fetching files", async (t) => {
  const options: Options = { missing: true };
  const { calls } = mockDatabase(t, options);

  assert.deepEqual(await getRepositoryInitializationStatus(repositoryId), {
    ok: false,
    statusCode: 404,
    message: "Repository was not found.",
  });
  options.missing = false;
  options.metadataFailure = true;
  assert.deepEqual(await getRepositoryInitializationStatus(repositoryId), {
    ok: false,
    statusCode: 500,
    message: "Unable to retrieve repository. Please try again later.",
  });
  assert.deepEqual(calls, [
    { path: "/rest/v1/repositories", method: "GET", offset: null },
    { path: "/rest/v1/repositories", method: "GET", offset: null },
  ]);
});

test("returns initializing status and available metadata without fetching files", async (t) => {
  const { calls } = mockDatabase(t);

  assert.deepEqual(await getRepositoryInitializationStatus(repositoryId), {
    ok: true,
    data: {
      repositoryId,
      status: "initializing",
      currentStage: "fetching_tree_sha",
      progress: 70,
      repository: metadata,
    },
  });
  assert.deepEqual(calls, [{ path: "/rest/v1/repositories", method: "GET", offset: null }]);
});

test("exposes indexing fields without changing repository browsing status", async (t) => {
  mockDatabase(t, {
    row: {
      ...databaseRow(),
      indexing_status: "partial",
      indexing_stage: "persisting_chunks",
      indexing_progress: 85,
      indexing_error: null,
    },
  });
  const result = await getRepositoryInitializationStatus(repositoryId);

  assert.ok(result.ok);
  assert.deepEqual(
    [
      result.data.indexingStatus,
      result.data.indexingStage,
      result.data.indexingProgress,
      result.data.indexingError,
    ],
    ["partial", "persisting_chunks", 85, null],
  );
  assert.equal(result.data.status, "initializing");
});

test("returns failed status and stored error without fetching files", async (t) => {
  const options: Options = {
    row: { ...databaseRow("failed", "failed", 80), error: "Stored failure" },
  };
  const { calls } = mockDatabase(t, options);

  assert.deepEqual(await getRepositoryInitializationStatus(repositoryId), {
    ok: true,
    data: {
      repositoryId,
      status: "failed",
      currentStage: "failed",
      progress: 80,
      repository: metadata,
      error: "Stored failure",
    },
  });
  assert.deepEqual(calls, [{ path: "/rest/v1/repositories", method: "GET", offset: null }]);
});

test("builds the nested tree for a completed repository from database entries only", async (t) => {
  const { calls } = mockDatabase(t, {
    row: databaseRow("completed", "completed", 100),
    files: [file("README.md"), file("src", "tree"), file("src/index.ts", "blob", 15)],
  });

  assert.deepEqual(await getRepositoryInitializationStatus(repositoryId), {
    ok: true,
    data: {
      repositoryId,
      status: "completed",
      currentStage: "completed",
      progress: 100,
      repository: metadata,
      tree: [
        {
          name: "src",
          path: "src",
          type: "directory",
          sha: "sha-src",
          children: [
            {
              name: "index.ts",
              path: "src/index.ts",
              type: "file",
              sha: "sha-src/index.ts",
              size: 15,
            },
          ],
        },
        { name: "README.md", path: "README.md", type: "file", sha: "sha-README.md" },
      ],
    },
  });
  assert.deepEqual(calls, [
    { path: "/rest/v1/repositories", method: "GET", offset: null },
    { path: "/rest/v1/repository_files", method: "GET", offset: 0 },
  ]);
});

test("includes an empty nested tree for a completed repository without files", async (t) => {
  mockDatabase(t, { row: databaseRow("completed", "completed", 100) });
  const result = await getRepositoryInitializationStatus(repositoryId);

  assert.ok(result.ok);
  assert.deepEqual(result.data.tree, []);
});

test("propagates a subsequent file-page failure without modifying persisted status", async (t) => {
  const { calls, diagnostics } = mockDatabase(t, {
    row: databaseRow("completed", "completed", 100),
    files: Array.from({ length: 500 }, (_, index) => file(`file-${index}`)),
    fileFailureAt: 500,
  });

  assert.deepEqual(await getRepositoryInitializationStatus(repositoryId), {
    ok: false,
    statusCode: 500,
    message: "Unable to retrieve repository files. Please try again later.",
  });
  assert.deepEqual(calls, [
    { path: "/rest/v1/repositories", method: "GET", offset: null },
    { path: "/rest/v1/repository_files", method: "GET", offset: 0 },
    { path: "/rest/v1/repository_files", method: "GET", offset: 500 },
  ]);
  assert.deepEqual(diagnostics, [
    [
      "Failed to retrieve repository files.",
      {
        repositoryId,
        offset: 500,
        code: "XX000",
      },
    ],
  ]);
});

test("returns a safe 500 for tree construction failure without writing status", async (t) => {
  const { calls } = mockDatabase(t, {
    row: databaseRow("completed", "completed", 100),
    files: [file("missing/child.txt")],
  });

  assert.deepEqual(await getRepositoryInitializationStatus(repositoryId), {
    ok: false,
    statusCode: 500,
    message: "Unable to build repository tree. Please try again later.",
  });
  assert.deepEqual(calls, [
    { path: "/rest/v1/repositories", method: "GET", offset: null },
    { path: "/rest/v1/repository_files", method: "GET", offset: 0 },
  ]);
});

test("controller preserves HTTP success and error response formats", async (t) => {
  const options: Options = {};

  mockDatabase(t, options);
  const endpoint = await startServer(t);
  const invalid = await nativeFetch(`${endpoint}/invalid/status`);

  assert.equal(invalid.status, 400);
  assert.deepEqual(await invalid.json(), { message: "Repository ID must be a valid UUID." });

  const success = await nativeFetch(`${endpoint}/${repositoryId}/status`);

  assert.equal(success.status, 200);
  assert.deepEqual(await success.json(), {
    repositoryId,
    status: "initializing",
    currentStage: "fetching_tree_sha",
    progress: 70,
    repository: metadata,
  });

  options.missing = true;
  const missing = await nativeFetch(`${endpoint}/${repositoryId}/status`);

  assert.equal(missing.status, 404);
  assert.deepEqual(await missing.json(), { message: "Repository was not found." });
});

test("unexpected service exceptions reach the existing Express error handler", async (t) => {
  const diagnostics: unknown[][] = [];

  t.mock.method(console, "error", (...args: unknown[]) => {
    diagnostics.push(args);
  });
  const endpoint = await startServer(t);

  unexpected = true;
  t.after(() => {
    unexpected = false;
  });
  const response = await nativeFetch(`${endpoint}/${repositoryId}/status`);

  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { status: "error", message: "Internal server error" });
  assert.equal(diagnostics.length, 1);
  assert.ok(diagnostics[0][0] instanceof Error);
  assert.doesNotMatch(diagnostics[0][0].message, /unexpected service failure/);
});

import assert from "node:assert/strict";
import { test } from "node:test";

import type { TestContext } from "node:test";

process.env.SUPABASE_URL = "https://example.supabase.co";
process.env.SUPABASE_SECRET_KEY = "synthetic-test-secret";

const { getRepositoryFromDatabase } =
  require("../src/services/repositories/store") as typeof import("../src/services/repositories/store");

const repositoryId = "123e4567-e89b-42d3-a456-426614174000";
const repositoryUrl = "https://github.com/owner/repo";
const columns =
  "repository_id,owner,name,repository_url,created_at,status,current_stage,progress,repository_metadata,tree_sha,tree_truncated,error,indexing_status,indexing_stage,indexing_progress,indexing_error";
const lookupError = {
  ok: false,
  statusCode: 500,
  message: "Unable to retrieve repository. Please try again later.",
};
const sensitiveMessage = "sensitive database detail synthetic-test-secret";

const metadata = {
  name: "repo",
  fullName: "owner/repo",
  description: null,
  defaultBranch: "main",
  language: "TypeScript",
  stargazersCount: 3,
  forksCount: 1,
  visibility: "public",
  htmlUrl: repositoryUrl,
};

function row(): Record<string, unknown> {
  return {
    repository_id: repositoryId,
    owner: "owner",
    name: "repo",
    repository_url: repositoryUrl,
    created_at: "2026-01-01T00:00:00.000Z",
    status: "completed",
    current_stage: "completed",
    progress: 100,
    repository_metadata: { ...metadata },
    tree_sha: "tree-sha",
    tree_truncated: false,
    error: null,
  };
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function mockLookup(t: TestContext, handler: () => Promise<Response>): void {
  t.mock.method(global, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
    );

    assert.equal(url.pathname, "/rest/v1/repositories");
    assert.equal(url.searchParams.get("select"), columns);
    assert.equal(url.searchParams.get("repository_id"), `eq.${repositoryId}`);
    assert.equal(init?.method, "GET");
    assert.notEqual(new Headers(init?.headers).get("Accept"), "application/vnd.pgrst.object+json");

    return handler();
  });
}

test("retrieves and maps only the requested repository columns and metadata", async (t) => {
  const databaseRow = {
    ...row(),
    tree: [{ path: "not-selected" }],
    flatTree: [{ path: "not-selected" }],
    repository_metadata: { ...metadata, extra: "not-selected" },
  };

  mockLookup(t, async () => json([databaseRow]));

  assert.deepEqual(await getRepositoryFromDatabase(repositoryId), {
    ok: true,
    data: {
      repositoryId,
      owner: "owner",
      name: "repo",
      repositoryUrl,
      createdAt: "2026-01-01T00:00:00.000Z",
      status: "completed",
      currentStage: "completed",
      progress: 100,
      repository: metadata,
      treeSha: "tree-sha",
      treeTruncated: false,
      error: undefined,
    },
  });
});

test("accepts null metadata and tree SHA and preserves a stored error", async (t) => {
  mockLookup(t, async () =>
    json([
      {
        ...row(),
        status: "failed",
        current_stage: "failed",
        repository_metadata: null,
        tree_sha: null,
        error: "Initialization failed.",
      },
    ]),
  );

  const result = await getRepositoryFromDatabase(repositoryId);

  assert.ok(result.ok);
  assert.equal(result.data.repository, null);
  assert.equal(result.data.treeSha, null);
  assert.equal(result.data.error, "Initialization failed.");
});

test("parses and validates indexing fields independently from initialization fields", async (t) => {
  let databaseRow: Record<string, unknown> = {
    ...row(),
    indexing_status: "partial",
    indexing_stage: "persisting_chunks",
    indexing_progress: 85,
    indexing_error: "safe",
  };

  mockLookup(t, async () => json([databaseRow]));
  const result = await getRepositoryFromDatabase(repositoryId);

  assert.ok(result.ok);
  assert.deepEqual(
    [
      result.data.indexingStatus,
      result.data.indexingStage,
      result.data.indexingProgress,
      result.data.indexingError,
    ],
    ["partial", "persisting_chunks", 85, "safe"],
  );
  for (const change of [
    { indexing_status: "unknown" },
    { indexing_stage: "unknown" },
    { indexing_progress: 101 },
    { indexing_error: 1 },
  ]) {
    databaseRow = { ...row(), ...change };
    assert.deepEqual(await getRepositoryFromDatabase(repositoryId), lookupError);
  }
});

test("returns 404 for zero rows without treating it as a database error", async (t) => {
  mockLookup(t, async () => json([]));

  assert.deepEqual(await getRepositoryFromDatabase(repositoryId), {
    ok: false,
    statusCode: 404,
    message: "Repository was not found.",
  });
});

test("returns a safe 500 for database errors and unexpected exceptions", async (t) => {
  const diagnostics: unknown[][] = [];

  t.mock.method(console, "error", (...args: unknown[]) => {
    diagnostics.push(args);
  });
  let exception = false;

  mockLookup(t, async () => {
    if (exception) {
      throw new Error(sensitiveMessage);
    }

    return json({ code: "XX000", message: sensitiveMessage }, 500);
  });

  assert.deepEqual(await getRepositoryFromDatabase(repositoryId), lookupError);
  exception = true;
  assert.deepEqual(await getRepositoryFromDatabase(repositoryId), lookupError);
  assert.equal(diagnostics.length, 2);
  assert.equal((diagnostics[0][1] as { code: string }).code, "XX000");
  assert.ok(!JSON.stringify(diagnostics).includes(sensitiveMessage));
});

test("treats multiple rows as a database error, not a missing repository", async (t) => {
  mockLookup(t, async () => json([row(), row()]));

  assert.deepEqual(await getRepositoryFromDatabase(repositoryId), lookupError);
});

test("rejects malformed database rows and metadata with a safe 500", async (t) => {
  let response: unknown = null;

  mockLookup(t, async () => json(response));
  const invalidRows = [
    [{}],
    ["not a record"],
    [{ ...row(), repository_id: "different-id" }],
    [{ ...row(), owner: null }],
    [{ ...row(), name: "" }],
    [{ ...row(), repository_url: "not a URL" }],
    [{ ...row(), created_at: "not a date" }],
    [{ ...row(), status: "unknown" }],
    [{ ...row(), current_stage: "unknown" }],
    [{ ...row(), progress: 101 }],
    [{ ...row(), progress: "50" }],
    [{ ...row(), tree_sha: 42 }],
    [{ ...row(), tree_truncated: "false" }],
    [{ ...row(), error: 42 }],
    [{ ...row(), repository_metadata: "not metadata" }],
    [{ ...row(), repository_metadata: { ...metadata, defaultBranch: null } }],
    [{ ...row(), repository_metadata: { ...metadata, stargazersCount: -1 } }],
    [{ ...row(), repository_metadata: { ...metadata, forksCount: "1" } }],
    [{ ...row(), repository_metadata: { ...metadata, htmlUrl: "invalid" } }],
    [{ ...row(), repository_metadata: { name: "repo" } }],
  ];

  for (response of invalidRows) {
    assert.deepEqual(await getRepositoryFromDatabase(repositoryId), lookupError);
  }

  response = "invalid body";
  assert.deepEqual(await getRepositoryFromDatabase(repositoryId), lookupError);
});

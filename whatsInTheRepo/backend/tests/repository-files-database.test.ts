import assert from "node:assert/strict";
import { test } from "node:test";

import type { TestContext } from "node:test";
import type { RepositoryTreeEntry } from "../src/services/github";

process.env.SUPABASE_URL = "https://example.supabase.co";
process.env.SUPABASE_SECRET_KEY = "synthetic-test-secret";

const { getRepositoryFilesFromDatabase } =
  require("../src/services/repositories/store") as typeof import("../src/services/repositories/store");

const repositoryId = "123e4567-e89b-42d3-a456-426614174000";
const failure = {
  ok: false,
  statusCode: 500,
  message: "Unable to retrieve repository files. Please try again later.",
};
const sensitiveMessage = "sensitive database detail synthetic-test-secret";

function row(index: number): {
  path: string;
  type: "blob" | "tree";
  sha: string;
  size: number | null;
} {
  return {
    path: `file-${String(index).padStart(4, "0")}`,
    type: index % 2 ? "blob" : "tree",
    sha: `sha-${index}`,
    size: index,
  };
}

function entry(index: number): RepositoryTreeEntry {
  const { path, type, sha, size } = row(index);

  return { path, type, sha, size: size ?? undefined };
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function mockPages(t: TestContext, handler: (offset: number) => Promise<Response>): number[] {
  const offsets: number[] = [];

  t.mock.method(global, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
    );

    assert.equal(url.pathname, "/rest/v1/repository_files");
    assert.equal(url.searchParams.get("select"), "path,type,sha,size");
    assert.equal(url.searchParams.get("repository_id"), `eq.${repositoryId}`);
    assert.equal(url.searchParams.get("order"), "path.asc");
    assert.equal(url.searchParams.get("limit"), "500");
    assert.equal(init?.method, "GET");
    const offset = Number(url.searchParams.get("offset"));

    offsets.push(offset);

    return handler(offset);
  });

  return offsets;
}

function mockDiagnostics(t: TestContext): unknown[][] {
  const diagnostics: unknown[][] = [];

  t.mock.method(console, "error", (...args: unknown[]) => {
    diagnostics.push(args);
  });

  return diagnostics;
}

function page(start: number, count: number): ReturnType<typeof row>[] {
  return Array.from({ length: count }, (_, index) => row(start + index));
}

test("returns an empty array when the repository has no entries", async (t) => {
  const offsets = mockPages(t, async () => json([]));

  assert.deepEqual(await getRepositoryFilesFromDatabase(repositoryId), { ok: true, data: [] });
  assert.deepEqual(offsets, [0]);
});

test("returns fewer than 500 entries and omits null sizes", async (t) => {
  const offsets = mockPages(t, async () =>
    json([{ ...row(0), size: null }, row(1), { ...row(2), size: Number.MAX_SAFE_INTEGER }]),
  );

  assert.deepEqual(await getRepositoryFilesFromDatabase(repositoryId), {
    ok: true,
    data: [
      { path: "file-0000", type: "tree", sha: "sha-0" },
      entry(1),
      { ...entry(2), size: Number.MAX_SAFE_INTEGER },
    ],
  });
  assert.deepEqual(offsets, [0]);
});

test("fetches an empty second page for exactly 500 entries", async (t) => {
  const offsets = mockPages(t, async (offset) => json(offset === 0 ? page(0, 500) : []));
  const result = await getRepositoryFilesFromDatabase(repositoryId);

  assert.ok(result.ok);
  assert.deepEqual(
    result.data,
    Array.from({ length: 500 }, (_, index) => entry(index)),
  );
  assert.deepEqual(offsets, [0, 500]);
});

test("fetches 1,200 entries sequentially across three pages", async (t) => {
  let active = false;
  const offsets = mockPages(t, async (offset) => {
    assert.equal(active, false);
    active = true;
    await Promise.resolve();
    active = false;

    return json(page(offset, Math.min(500, 1200 - offset)));
  });

  const result = await getRepositoryFilesFromDatabase(repositoryId);

  assert.ok(result.ok);
  assert.deepEqual(
    result.data,
    Array.from({ length: 1200 }, (_, index) => entry(index)),
  );
  assert.deepEqual(offsets, [0, 500, 1000]);
});

test("discards prior entries and logs a safe database error on a subsequent page", async (t) => {
  const diagnostics = mockDiagnostics(t);
  const offsets = mockPages(t, async (offset) => {
    if (offset === 0) {
      return json(page(0, 500));
    }

    return json({ code: "XX000", message: sensitiveMessage }, 500);
  });

  assert.deepEqual(await getRepositoryFilesFromDatabase(repositoryId), failure);
  assert.deepEqual(offsets, [0, 500]);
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
  assert.ok(!JSON.stringify(diagnostics).includes(sensitiveMessage));
});

test("rejects malformed rows and never returns earlier valid entries", async (t) => {
  const diagnostics = mockDiagnostics(t);
  let malformed: unknown;
  const offsets = mockPages(t, async (offset) => {
    if (offset === 0) {
      return json(page(0, 500));
    }

    return json([row(500), malformed]);
  });
  const invalidRows = [
    null,
    "invalid",
    { ...row(501), path: "" },
    { ...row(501), path: "   " },
    { ...row(501), path: 1 },
    { ...row(501), type: "file" },
    { ...row(501), sha: "" },
    { ...row(501), sha: "   " },
    { ...row(501), sha: 1 },
    { ...row(501), size: -1 },
    { ...row(501), size: 1.5 },
    { ...row(501), size: Number.MAX_SAFE_INTEGER + 1 },
    { ...row(501), size: "1" },
    { path: "file", type: "blob", sha: "sha" },
  ];

  for (malformed of invalidRows) {
    assert.deepEqual(await getRepositoryFilesFromDatabase(repositoryId), failure);
  }

  assert.deepEqual(offsets, Array.from({ length: invalidRows.length }, () => [0, 500]).flat());
  assert.deepEqual(
    diagnostics,
    Array.from({ length: invalidRows.length }, () => [
      "Failed to retrieve repository files.",
      { repositoryId, offset: 500, code: undefined },
    ]),
  );
});

test("rejects a non-array or oversized page and logs the failing offset", async (t) => {
  const diagnostics = mockDiagnostics(t);
  let oversized = false;

  mockPages(t, async (offset) => {
    if (offset === 0) {
      return json(page(0, 500));
    }

    return json(oversized ? page(500, 501) : null);
  });

  assert.deepEqual(await getRepositoryFilesFromDatabase(repositoryId), failure);
  oversized = true;
  assert.deepEqual(await getRepositoryFilesFromDatabase(repositoryId), failure);
  assert.equal(diagnostics.length, 2);
  assert.deepEqual(diagnostics[0], [
    "Failed to retrieve repository files.",
    {
      repositoryId,
      offset: 500,
      code: undefined,
    },
  ]);
});

test("logs unexpected exceptions without exposing details and returns no partial data", async (t) => {
  const diagnostics = mockDiagnostics(t);

  mockPages(t, async (offset) => {
    if (offset === 0) {
      return json(page(0, 500));
    }

    const error = new Error(sensitiveMessage);

    error.name = "AbortError";
    throw error;
  });

  assert.deepEqual(await getRepositoryFilesFromDatabase(repositoryId), failure);
  assert.deepEqual(diagnostics, [
    [
      "Failed to retrieve repository files.",
      {
        repositoryId,
        offset: 500,
        code: undefined,
      },
    ],
  ]);
  assert.ok(!JSON.stringify(diagnostics).includes(sensitiveMessage));
});

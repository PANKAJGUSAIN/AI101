import assert from "node:assert/strict";
import { test } from "node:test";

import type { TestContext } from "node:test";
import type { RepositoryTreeEntry } from "../src/services/github";

process.env.SUPABASE_URL = "https://example.supabase.co";
process.env.SUPABASE_SECRET_KEY = "synthetic-test-secret";

const { getRepositoryFilesByPaths } =
  require("../src/services/repositories/store") as typeof import("../src/services/repositories/store");

const repositoryId = "123e4567-e89b-42d3-a456-426614174000";
const failure = {
  ok: false,
  statusCode: 500,
  message: "Unable to retrieve repository files. Please try again later.",
};
const sensitiveMessage = "sensitive database detail synthetic-test-secret";

function row(path: string, type: "blob" | "tree" = "blob", size: number | null = 0) {
  return { path, type, sha: `sha:${path}`, size };
}

function entry(
  path: string,
  type: "blob" | "tree" = "blob",
  size: number | null = 0,
): RepositoryTreeEntry {
  return { path, type, sha: `sha:${path}`, ...(size === null ? {} : { size }) };
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function mockLookups(
  t: TestContext,
  handler: (filter: string, call: number) => Promise<Response>,
): string[] {
  const filters: string[] = [];

  t.mock.method(global, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
    );

    assert.equal(url.pathname, "/rest/v1/repository_files");
    assert.equal(url.searchParams.get("select"), "path,type,sha,size");
    assert.equal(url.searchParams.get("repository_id"), `eq.${repositoryId}`);
    assert.equal(url.searchParams.get("order"), null);
    assert.equal(url.searchParams.get("limit"), null);
    assert.equal(init?.method, "GET");
    const filter = url.searchParams.get("path");

    assert.ok(filter);
    filters.push(filter);

    return handler(filter, filters.length - 1);
  });

  return filters;
}

function mockDiagnostics(t: TestContext): unknown[][] {
  const diagnostics: unknown[][] = [];

  t.mock.method(console, "error", (...args: unknown[]) => {
    diagnostics.push(args);
  });

  return diagnostics;
}

function paths(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `file-${index}`);
}

function inFilter(values: string[]): string {
  return `in.(${values.join(",")})`;
}

test("empty paths return success without querying the database", async (t) => {
  const filters = mockLookups(t, async () => json([]));

  assert.deepEqual(await getRepositoryFilesByPaths(repositoryId, []), { ok: true, data: [] });
  assert.deepEqual(filters, []);
});

test("looks up a single path and returns only matching blob entries", async (t) => {
  const filters = mockLookups(t, async () =>
    json([row("unrequested"), row("README.md", "blob", 23)]),
  );

  assert.deepEqual(await getRepositoryFilesByPaths(repositoryId, ["README.md"]), {
    ok: true,
    data: [entry("README.md", "blob", 23)],
  });
  assert.deepEqual(filters, [inFilter(["README.md"])]);
});

test("retrieves multiple paths and directory entries with nullable size", async (t) => {
  const filters = mockLookups(t, async () =>
    json([
      row("src", "tree", null),
      row("src/index.ts", "blob", 0),
      row("README.md", "blob", Number.MAX_SAFE_INTEGER),
    ]),
  );

  assert.deepEqual(
    await getRepositoryFilesByPaths(repositoryId, ["README.md", "src", "src/index.ts"]),
    {
      ok: true,
      data: [
        entry("src", "tree", null),
        entry("src/index.ts"),
        entry("README.md", "blob", Number.MAX_SAFE_INTEGER),
      ],
    },
  );
  assert.deepEqual(filters, [inFilter(["README.md", "src", "src/index.ts"])]);
});

test("deduplicates paths and treats missing paths as a successful partial match", async (t) => {
  const filters = mockLookups(t, async () => json([row("present")]));

  assert.deepEqual(
    await getRepositoryFilesByPaths(repositoryId, ["present", "missing", "present", "missing"]),
    {
      ok: true,
      data: [entry("present")],
    },
  );
  assert.deepEqual(filters, [inFilter(["present", "missing"])]);
});

test("all missing paths return an empty successful result", async (t) => {
  const diagnostics = mockDiagnostics(t);
  const filters = mockLookups(t, async () => json([]));

  assert.deepEqual(await getRepositoryFilesByPaths(repositoryId, ["missing", "also-missing"]), {
    ok: true,
    data: [],
  });
  assert.deepEqual(filters, [inFilter(["missing", "also-missing"])]);
  assert.deepEqual(diagnostics, []);
});

test("preserves case, spaces, Unicode and special characters in exact paths", async (t) => {
  const requested = [
    "Read Me.md",
    "read me.md",
    "docs/café-東京.md",
    "file,comma.txt",
    "dir/(nested).txt",
    "hash#and+percent%.txt",
    "question?.txt",
    "star*:colon.txt",
    'quote".txt',
    "back\\slash.txt",
    'both,"quoted"\\(x).txt',
  ];
  const filters = mockLookups(t, async () => json(requested.map((path) => row(path))));

  assert.deepEqual(await getRepositoryFilesByPaths(repositoryId, requested), {
    ok: true,
    data: requested.map((path) => entry(path)),
  });
  assert.deepEqual(filters, [
    inFilter([
      "Read Me.md",
      "read me.md",
      "docs/café-東京.md",
      '"file,comma.txt"',
      '"dir/(nested).txt"',
      "hash#and+percent%.txt",
      "question?.txt",
      "star*:colon.txt",
      '"quote\\".txt"',
      '"back\\\\slash.txt"',
      '"both,\\"quoted\\"\\\\(x).txt"',
    ]),
  ]);
});

test("looks up up to 50 unique paths per batch sequentially and accumulates matches", async (t) => {
  const requested = paths(101);
  let active = false;
  const filters = mockLookups(t, async (_filter, call) => {
    assert.equal(active, false);
    active = true;
    await Promise.resolve();
    active = false;

    return json(requested.slice(call * 50, (call + 1) * 50).map((path) => row(path)));
  });
  const result = await getRepositoryFilesByPaths(repositoryId, [
    ...requested.slice(0, 50),
    requested[0],
    ...requested.slice(50),
    requested[75],
  ]);

  assert.deepEqual(result, { ok: true, data: requested.map((path) => entry(path)) });
  assert.deepEqual(filters, [
    inFilter(requested.slice(0, 50)),
    inFilter(requested.slice(50, 100)),
    inFilter(requested.slice(100)),
  ]);
});

test("stops on a later database failure and discards prior results", async (t) => {
  const diagnostics = mockDiagnostics(t);
  const requested = paths(101);
  const filters = mockLookups(t, async (_filter, call) => {
    if (call === 0) {
      return json([row(requested[0])]);
    }

    return json({ code: "XX000", message: sensitiveMessage }, 500);
  });

  assert.deepEqual(await getRepositoryFilesByPaths(repositoryId, requested), failure);
  assert.deepEqual(filters, [inFilter(requested.slice(0, 50)), inFilter(requested.slice(50, 100))]);
  assert.deepEqual(diagnostics, [
    [
      "Failed to retrieve repository files.",
      {
        repositoryId,
        offset: 50,
        code: "XX000",
      },
    ],
  ]);
  assert.ok(!JSON.stringify(diagnostics).includes(sensitiveMessage));
});

test("rejects malformed responses and rows in a later batch without returning partial results", async (t) => {
  const diagnostics = mockDiagnostics(t);
  const requested = paths(51);
  let malformed: unknown = null;

  mockLookups(t, async (filter) => {
    if (filter === inFilter(requested.slice(0, 50))) {
      return json([row(requested[0])]);
    }

    return json(malformed);
  });
  for (malformed of [
    null,
    {},
    [null],
    [row(requested[50]), { ...row(requested[50]), type: "commit" }],
    [{ ...row(requested[50]), size: -1 }],
    [{ path: requested[50], type: "blob", sha: "sha" }],
    Array.from({ length: 51 }, () => row(requested[50])),
  ]) {
    assert.deepEqual(await getRepositoryFilesByPaths(repositoryId, requested), failure);
  }

  assert.deepEqual(
    diagnostics,
    Array.from({ length: 7 }, () => [
      "Failed to retrieve repository files.",
      { repositoryId, offset: 50, code: undefined },
    ]),
  );
});

test("logs unexpected exceptions safely and stops without partial results", async (t) => {
  const diagnostics = mockDiagnostics(t);
  const requested = paths(101);
  const filters = mockLookups(t, async (_filter, call) => {
    if (call === 0) {
      return json([row(requested[0])]);
    }

    const error = new Error(sensitiveMessage);

    error.name = "AbortError";
    Object.assign(error, { code: sensitiveMessage });
    throw error;
  });

  assert.deepEqual(await getRepositoryFilesByPaths(repositoryId, requested), failure);
  assert.equal(filters.length, 2);
  assert.deepEqual(diagnostics, [
    [
      "Failed to retrieve repository files.",
      {
        repositoryId,
        offset: 50,
        code: undefined,
      },
    ],
  ]);
  assert.ok(!JSON.stringify(diagnostics).includes(sensitiveMessage));
});

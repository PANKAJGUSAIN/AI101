import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { once } from "node:events";
import { test } from "node:test";

import type { TestContext } from "node:test";

process.env.SUPABASE_URL = "https://example.supabase.co";
process.env.SUPABASE_SECRET_KEY = "synthetic-test-secret";

const { fetchRepositoryFileContent, fetchRepositoryFileContents } =
  require("../src/services/repositories/file-content") as typeof import("../src/services/repositories/file-content");
const { app } = require("../src/app") as typeof import("../src/app");
const nativeFetch = global.fetch;

const repositoryId = "123e4567-e89b-42d3-a456-426614174000";
const repositoryUrl = "https://github.com/owner/repo";
const fileError = "Unable to retrieve repository files. Please try again later.";
const repositoryError = "Unable to retrieve repository. Please try again later.";
const sensitiveMessage = "sensitive database detail synthetic-test-secret";

function repositoryRow(status = "completed") {
  return {
    repository_id: repositoryId,
    owner: "owner",
    name: "repo",
    repository_url: repositoryUrl,
    created_at: "2026-01-01T00:00:00.000Z",
    status,
    current_stage: status === "completed" ? "completed" : "fetching_metadata",
    progress: status === "completed" ? 100 : 50,
    repository_metadata: null,
    tree_sha: null,
    tree_truncated: false,
    error: null,
  };
}

function entry(path: string, type = "blob") {
  return { path, type, sha: `sha-${path}`, size: null };
}

function selection(...paths: string[]) {
  return paths.map((path) => ({ repositoryId, path }));
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

type Options = {
  status?: string;
  missing?: boolean;
  repositoryFailure?: boolean;
  files?: ReturnType<typeof entry>[];
  filesFailure?: boolean;
  githubFailures?: Record<string, number>;
  githubException?: string;
  beforeBlob?: () => Promise<void>;
};

function mockDatabase(t: TestContext, options: Options = {}) {
  const calls: { kind: string; value: string }[] = [];
  const diagnostics: unknown[][] = [];

  t.mock.method(console, "error", (...args: unknown[]) => {
    diagnostics.push(args);
  });
  t.mock.method(global, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
    );

    if (url.hostname === "example.supabase.co") {
      assert.equal(init?.method, "GET");
      assert.equal(url.searchParams.get("repository_id"), `eq.${repositoryId}`);
      if (url.pathname === "/rest/v1/repositories") {
        calls.push({ kind: "repository", value: repositoryId });
        if (options.repositoryFailure) {
          return json({ code: "XX000", message: sensitiveMessage }, 500);
        }

        return json(options.missing ? [] : [repositoryRow(options.status)]);
      }

      assert.equal(url.pathname, "/rest/v1/repository_files");
      assert.equal(url.searchParams.get("select"), "path,type,sha,size");
      const filter = url.searchParams.get("path") ?? "";

      calls.push({ kind: "files", value: filter });
      if (options.filesFailure) {
        return json({ code: "XX000", message: sensitiveMessage }, 500);
      }

      return json(options.files ?? []);
    }

    assert.equal(url.hostname, "api.github.com");
    const sha = decodeURIComponent(url.pathname.split("/").at(-1) ?? "");

    calls.push({ kind: "github", value: sha });
    await options.beforeBlob?.();
    if (options.githubException === sha) {
      throw new Error(sensitiveMessage);
    }

    const status = options.githubFailures?.[sha];

    if (status) {
      return json({ message: sensitiveMessage }, status);
    }

    return json({ content: Buffer.from(`content:${sha}`).toString("base64"), encoding: "base64" });
  });

  return { calls, diagnostics };
}

test("rejects invalid UUIDs and preserves body and selection validation before database calls", async (t) => {
  const { calls } = mockDatabase(t);

  assert.deepEqual(await fetchRepositoryFileContents(" ", selection("a")), {
    ok: false,
    statusCode: 400,
    message: "Repository ID is required.",
  });
  assert.deepEqual(await fetchRepositoryFileContents("invalid", selection("a")), {
    ok: false,
    statusCode: 400,
    message: "Repository ID must be a valid UUID.",
  });
  assert.deepEqual(await fetchRepositoryFileContents(repositoryId, {}), {
    ok: false,
    statusCode: 400,
    message: "Request body must be a selected-files array or an object with a files array.",
  });
  assert.deepEqual(await fetchRepositoryFileContents(repositoryId, []), {
    ok: false,
    statusCode: 400,
    message: "files must contain at least one selected file.",
  });
  assert.deepEqual(
    await fetchRepositoryFileContents(repositoryId, [{ repositoryId: "other", path: "a" }]),
    {
      ok: false,
      statusCode: 400,
      message: "Selected file repositoryId does not match the repository.",
    },
  );
  assert.deepEqual(await fetchRepositoryFileContents(repositoryId, selection(" ")), {
    ok: false,
    statusCode: 400,
    message: "Each selected file must include a valid path.",
  });
  assert.deepEqual(calls, []);
});

test("normalizes UUIDs consistently and accepts equivalent uppercase selection IDs", async (t) => {
  const { calls } = mockDatabase(t, { files: [entry("a")] });
  const result = await fetchRepositoryFileContents(repositoryId.toUpperCase(), {
    files: [{ repositoryId: repositoryId.toUpperCase(), path: " a " }],
  });

  assert.deepEqual(result, {
    ok: true,
    data: { files: [{ path: "a", content: "content:sha-a", success: true }] },
  });
  assert.deepEqual(
    calls.map(({ kind }) => kind),
    ["repository", "files", "github"],
  );
});

test("propagates repository not found and repository database errors", async (t) => {
  const options: Options = { missing: true };
  const { calls } = mockDatabase(t, options);

  assert.deepEqual(await fetchRepositoryFileContents(repositoryId, selection("a")), {
    ok: false,
    statusCode: 404,
    message: "Repository was not found.",
  });
  options.missing = false;
  options.repositoryFailure = true;
  assert.deepEqual(await fetchRepositoryFileContents(repositoryId, selection("a")), {
    ok: false,
    statusCode: 500,
    message: repositoryError,
  });
  assert.deepEqual(calls, [
    { kind: "repository", value: repositoryId },
    { kind: "repository", value: repositoryId },
  ]);
});

test("returns 409 for non-completed repositories without querying files", async (t) => {
  const options: Options = {};
  const { calls } = mockDatabase(t, options);

  for (const status of ["initializing", "failed"]) {
    options.status = status;
    assert.deepEqual(await fetchRepositoryFileContents(repositoryId, selection("a")), {
      ok: false,
      statusCode: 409,
      message: "Repository file tree is not ready.",
    });
  }

  assert.deepEqual(calls, [
    { kind: "repository", value: repositoryId },
    { kind: "repository", value: repositoryId },
  ]);
});

test("retrieves a single blob from GitHub using database owner, name and SHA", async (t) => {
  const { calls } = mockDatabase(t, { files: [entry("README.md")] });

  assert.deepEqual(await fetchRepositoryFileContents(repositoryId, selection("README.md")), {
    ok: true,
    data: { files: [{ path: "README.md", content: "content:sha-README.md", success: true }] },
  });
  assert.deepEqual(calls, [
    { kind: "repository", value: repositoryId },
    { kind: "files", value: "in.(README.md)" },
    { kind: "github", value: "sha-README.md" },
  ]);
});

test("retrieves multiple files, preserving original order and duplicate selections", async (t) => {
  const { calls } = mockDatabase(t, { files: [entry("a"), entry("b"), entry("c")] });

  assert.deepEqual(await fetchRepositoryFileContents(repositoryId, selection("c", "a", "c", "b")), {
    ok: true,
    data: {
      files: [
        { path: "c", content: "content:sha-c", success: true },
        { path: "a", content: "content:sha-a", success: true },
        { path: "c", content: "content:sha-c", success: true },
        { path: "b", content: "content:sha-b", success: true },
      ],
    },
  });
  assert.deepEqual(calls, [
    { kind: "repository", value: repositoryId },
    { kind: "files", value: "in.(c,a,b)" },
    { kind: "github", value: "sha-c" },
    { kind: "github", value: "sha-a" },
    { kind: "github", value: "sha-c" },
    { kind: "github", value: "sha-b" },
  ]);
});

test("returns individual missing-file and directory errors alongside partial success", async (t) => {
  const { calls } = mockDatabase(t, { files: [entry("src", "tree"), entry("a")] });

  assert.deepEqual(
    await fetchRepositoryFileContents(repositoryId, selection("missing", "src", "a")),
    {
      ok: true,
      data: {
        files: [
          { path: "missing", success: false, error: "File not found in repository." },
          { path: "src", success: false, error: "Requested path is not a file." },
          { path: "a", content: "content:sha-a", success: true },
        ],
      },
    },
  );
  assert.deepEqual(
    calls.map(({ kind }) => kind),
    ["repository", "files", "github"],
  );
});

test("propagates file metadata database failures and never fetches GitHub", async (t) => {
  const { calls, diagnostics } = mockDatabase(t, { filesFailure: true });

  assert.deepEqual(await fetchRepositoryFileContents(repositoryId, selection("a")), {
    ok: false,
    statusCode: 500,
    message: fileError,
  });
  assert.deepEqual(
    calls.map(({ kind }) => kind),
    ["repository", "files"],
  );
  assert.deepEqual(diagnostics, [
    [
      "Failed to retrieve repository files.",
      {
        repositoryId,
        offset: 0,
        code: "XX000",
      },
    ],
  ]);
  assert.ok(!JSON.stringify(diagnostics).includes(sensitiveMessage));
});

test("keeps individual GitHub failures separate from other results", async (t) => {
  mockDatabase(t, {
    files: [entry("a"), entry("b"), entry("c")],
    githubFailures: { "sha-b": 404 },
    githubException: "sha-c",
  });
  assert.deepEqual(await fetchRepositoryFileContents(repositoryId, selection("a", "b", "c")), {
    ok: true,
    data: {
      files: [
        { path: "a", content: "content:sha-a", success: true },
        {
          path: "b",
          success: false,
          error: "GitHub repository blob was not found or is inaccessible.",
        },
        {
          path: "c",
          success: false,
          error: "Unable to reach the GitHub API. Please try again later.",
        },
      ],
    },
  });
});

test("single-file helper uses the same database-backed path", async (t) => {
  mockDatabase(t, { files: [entry("a")] });
  assert.deepEqual(await fetchRepositoryFileContent(repositoryId, "a"), {
    path: "a",
    content: "content:sha-a",
    success: true,
  });
});

test("controller preserves HTTP success and error response contracts", async (t) => {
  const options: Options = { files: [entry("a")] };

  mockDatabase(t, options);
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
  const endpoint = `http://127.0.0.1:${address.port}/api/repositories/${repositoryId}/files`;
  const request = () =>
    nativeFetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(selection("a")),
    });
  const success = await request();

  assert.equal(success.status, 200);
  assert.deepEqual(await success.json(), {
    files: [{ path: "a", content: "content:sha-a", success: true }],
  });
  options.filesFailure = true;
  const failure = await request();

  assert.equal(failure.status, 500);
  assert.deepEqual(await failure.json(), { message: fileError });
});

test("status and file retrieval work in a fresh backend process without an in-memory record", () => {
  const script = `
    const assert = require('node:assert/strict');
    const { app } = require('./src/app.ts');
    const nativeFetch = global.fetch;
    const id = '${repositoryId}';
    global.fetch = async (input) => {
      const url = new URL(String(input));
      if (url.pathname === '/rest/v1/repositories') {
        return new Response(JSON.stringify([${JSON.stringify(repositoryRow())}]));
      }
      if (url.pathname === '/rest/v1/repository_files') {
        return new Response(JSON.stringify([{ path: 'a', type: 'blob', sha: 'sha-a', size: null }]));
      }
      assert.equal(url.hostname, 'api.github.com');
      return new Response(JSON.stringify({ content: Buffer.from('fresh process').toString('base64'), encoding: 'base64' }));
    };
    const server = app.listen(0, '127.0.0.1', async () => {
      try {
        const endpoint = 'http://127.0.0.1:' + server.address().port + '/api/repositories/' + id;
        const [status, files] = await Promise.all([
          nativeFetch(endpoint + '/status'),
          nativeFetch(endpoint + '/files', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify([{ repositoryId: id, path: 'a' }]),
          }),
        ]);
        console.log(JSON.stringify([
          { status: status.status, body: await status.json() },
          { status: files.status, body: await files.json() },
        ]));
      } catch {
        process.exitCode = 1;
      } finally {
        server.close();
      }
    });
  `;
  const child = spawnSync(process.execPath, ["--import", "tsx", "-e", script], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_SECRET_KEY: "synthetic-test-secret",
    },
    encoding: "utf8",
  });

  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), [
    {
      status: 200,
      body: {
        repositoryId,
        status: "completed",
        currentStage: "completed",
        progress: 100,
        tree: [{ name: "a", path: "a", type: "file", sha: "sha-a" }],
      },
    },
    { status: 200, body: { files: [{ path: "a", content: "fresh process", success: true }] } },
  ]);
});

test("bounds concurrent blob requests while preserving selection order", async (t) => {
  const paths = Array.from({ length: 13 }, (_, index) => String(index));
  let active = 0;
  let peak = 0;

  mockDatabase(t, {
    files: paths.map((path) => entry(path)),
    async beforeBlob() {
      peak = Math.max(peak, ++active);
      await new Promise<void>((resolve) => setImmediate(resolve));
      active--;
    },
  });

  const result = await fetchRepositoryFileContents(repositoryId, selection(...paths));

  assert.equal(peak, 5);
  assert.deepEqual(result, {
    ok: true,
    data: {
      files: paths.map((path) => ({ path, content: `content:sha-${path}`, success: true })),
    },
  });
});

import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test } from "node:test";

import { REPOSITORY_CHUNKS_BATCH_SIZE } from "../src/services/repositories/constants";
import { GEMINI_EMBEDDING } from "../src/services/rag/embeddings/generation/constants";

import type { TestContext } from "node:test";
import type { RepositoryChunkEmbedding } from "../src/services/rag";

process.env.SUPABASE_URL = "https://example.supabase.co";
process.env.SUPABASE_SECRET_KEY = "synthetic-test-secret";

const { persistRepositoryChunks } =
  require("../src/services/repositories/chunk-persistence") as typeof import("../src/services/repositories/chunk-persistence");

const repositoryId = "123e4567-e89b-42d3-a456-426614174000";
const fileId = (index: number) => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
const chunkId = (index: number) => `10000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
const vector = () => [0.25, ...Array<number>(GEMINI_EMBEDDING.dimensions - 1).fill(0)];

function item(path = "src/a.ts", chunkIndex = 0, inputIndex = 0): RepositoryChunkEmbedding {
  const content = `synthetic ${path}:${chunkIndex}`;

  return {
    inputIndex,
    file: { entry: { path, sha: `sha:${path}`, type: "blob" }, score: 1, reasons: [path] },
    chunk: {
      filePath: path,
      language: "typescript",
      content,
      chunkIndex,
      startLine: 1,
      endLine: 2,
      sizeBytes: Buffer.byteLength(content),
      symbolName: "example",
      symbolType: "function",
    },
    embedding: vector(),
  };
}

function row(path: string, index = 1) {
  return {
    file_id: fileId(index),
    path,
    type: "blob",
    sha: `sha:${path}`,
    repository_id: repositoryId,
  };
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

interface WriteRow {
  file_id: string;
  chunk_index: number;
  content: string;
  language: string;
  start_line: number;
  end_line: number;
  symbol_name: string | null;
  symbol_type: string | null;
  size_bytes: number;
  embedding: number[];
  embedding_model: string;
}

function written(rows: WriteRow[]): unknown[] {
  return rows.map((row) => ({
    chunk_id: chunkId(Number(row.file_id.slice(-12)) * 1000 + row.chunk_index),
    file_id: row.file_id,
    chunk_index: row.chunk_index,
  }));
}

function mockDatabase(
  t: TestContext,
  lookup: (paths: string[], call: number) => Promise<Response>,
  write: (rows: WriteRow[], call: number) => Promise<Response> = async (rows) =>
    json(written(rows)),
) {
  const lookups: string[][] = [];
  const writes: WriteRow[][] = [];

  t.mock.method(global, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
    );

    if (url.pathname === "/rest/v1/repository_files") {
      assert.equal(init?.method, "GET");
      assert.equal(url.searchParams.get("select"), "file_id,path,type,sha,repository_id");
      assert.equal(url.searchParams.get("repository_id"), `eq.${repositoryId}`);
      const filter = url.searchParams.get("path");

      assert.ok(filter);
      assert.ok(filter.startsWith("in.("));
      const paths = filter
        .slice(4, -1)
        .split(",")
        .map((value) => value.replace(/^"|"$/g, ""));

      lookups.push(paths);

      return lookup(paths, lookups.length - 1);
    }

    assert.equal(url.pathname, "/rest/v1/repository_chunks");
    assert.equal(init?.method, "POST");
    assert.equal(url.searchParams.get("select"), "chunk_id,file_id,chunk_index");
    assert.equal(url.searchParams.get("on_conflict"), "file_id,chunk_index");
    assert.ok(new Headers(init?.headers).get("prefer")?.includes("resolution=merge-duplicates"));
    const rows = JSON.parse(String(init?.body)) as WriteRow[];

    writes.push(rows);

    return write(rows, writes.length - 1);
  });

  return { lookups, writes };
}

test("persists chunks with confirmed IDs, exact metadata and one scoped lookup per unique path", async (t) => {
  const first = item("src/a.ts", 0, 5);
  const second = item("src/a.ts", 1, 7);
  const third = item("src/b.ts", 0, 9);

  third.chunk.symbolName = undefined;
  third.chunk.symbolType = undefined;
  const mock = mockDatabase(
    t,
    async (paths) => json(paths.map((path) => row(path, path.endsWith("a.ts") ? 1 : 2))),
    async (rows) => json(written(rows).reverse()),
  );
  const result = await persistRepositoryChunks(repositoryId.toUpperCase(), [first, second, third]);

  assert.equal(result.ok, true);
  if (!result.ok) {
    return;
  }

  assert.deepEqual(result.data.persistedChunks, [
    {
      inputIndex: 5,
      fileId: fileId(1),
      filePath: "src/a.ts",
      chunkIndex: 0,
      chunkId: chunkId(1000),
    },
    {
      inputIndex: 7,
      fileId: fileId(1),
      filePath: "src/a.ts",
      chunkIndex: 1,
      chunkId: chunkId(1001),
    },
    {
      inputIndex: 9,
      fileId: fileId(2),
      filePath: "src/b.ts",
      chunkIndex: 0,
      chunkId: chunkId(2000),
    },
  ]);
  assert.deepEqual(result.data.failedChunks, []);
  assert.deepEqual(mock.lookups, [["src/a.ts", "src/b.ts"]]);
  assert.deepEqual(mock.writes[0][0], {
    file_id: fileId(1),
    chunk_index: 0,
    content: first.chunk.content,
    language: "typescript",
    start_line: 1,
    end_line: 2,
    symbol_name: "example",
    symbol_type: "function",
    size_bytes: first.chunk.sizeBytes,
    embedding: vector(),
    embedding_model: GEMINI_EMBEDDING.model,
  });
  assert.equal(mock.writes[0][2].symbol_name, null);
  assert.equal(mock.writes[0][2].symbol_type, null);
});

test("rejects missing, mismatched and duplicate file mappings before any write", async (t) => {
  let rows: unknown[] = [];
  const mock = mockDatabase(t, async () => json(rows));
  let result = await persistRepositoryChunks(repositoryId, [item()]);

  assert.equal(result.ok, false);
  assert.equal(result.ok ? undefined : result.statusCode, 404);
  assert.equal(result.data.failedChunks[0].reason, "missing_file_mapping");

  rows = [{ ...row("src/a.ts"), sha: "different" }];
  result = await persistRepositoryChunks(repositoryId, [item()]);
  assert.equal(result.ok ? undefined : result.statusCode, 409);
  assert.equal(result.data.failedChunks[0].reason, "file_mapping_mismatch");

  rows = [{ ...row("src/a.ts"), type: "tree" }];
  result = await persistRepositoryChunks(repositoryId, [item()]);
  assert.equal(result.data.failedChunks[0].reason, "file_mapping_mismatch");

  rows = [row("src/a.ts"), row("src/a.ts")];
  result = await persistRepositoryChunks(repositoryId, [item()]);
  assert.equal(result.data.failedChunks[0].reason, "file_mapping_mismatch");
  assert.equal(mock.writes.length, 0);
});

test("requires the normalized repository ID on every lookup row", async (t) => {
  t.mock.method(console, "error", () => {});
  const mock = mockDatabase(t, async () =>
    json([{ ...row("src/a.ts"), repository_id: "99999999-9999-4999-8999-999999999999" }]),
  );
  const result = await persistRepositoryChunks(repositoryId, [item()]);

  assert.equal(result.ok ? undefined : result.statusCode, 500);
  assert.equal(result.data.failedChunks[0].reason, "lookup_failed");
  assert.equal(mock.writes.length, 0);
});

test("rejects missing repository IDs and accepts matching IDs with different casing", async (t) => {
  t.mock.method(console, "error", () => {});
  let includeId = false;
  const mock = mockDatabase(t, async () =>
    json([
      includeId
        ? { ...row("src/a.ts"), repository_id: repositoryId.toUpperCase() }
        : {
            file_id: fileId(1),
            path: "src/a.ts",
            type: "blob",
            sha: "sha:src/a.ts",
          },
    ]),
  );
  const missing = await persistRepositoryChunks(repositoryId, [item()]);

  assert.equal(missing.ok ? undefined : missing.statusCode, 500);
  assert.equal(missing.data.failedChunks[0].reason, "lookup_failed");
  assert.equal(mock.writes.length, 0);
  includeId = true;
  assert.equal((await persistRepositoryChunks(repositoryId, [item()])).ok, true);
  assert.equal(mock.writes.length, 1);
});

test("rejects zero and mismatched UTF-8 byte sizes before database calls", async (t) => {
  const mock = mockDatabase(t, async (paths) => json(paths.map((path) => row(path))));
  const value = item();

  value.chunk.content = "héllo 🌍";
  value.chunk.sizeBytes = 0;
  let result = await persistRepositoryChunks(repositoryId, [value]);

  assert.equal(result.data.failedChunks[0].reason, "invalid_chunk");
  value.chunk.sizeBytes = value.chunk.content.length;
  result = await persistRepositoryChunks(repositoryId, [value]);
  assert.equal(result.data.failedChunks[0].reason, "invalid_chunk");
  assert.equal(mock.lookups.length, 0);
  value.chunk.sizeBytes = Buffer.byteLength(value.chunk.content, "utf8");
  result = await persistRepositoryChunks(repositoryId, [value]);
  assert.equal(result.ok, true);
  assert.equal(mock.writes[0][0].size_bytes, 11);
});

test("rejects paths outside the current lookup batch, including paths requested in a later batch", async (t) => {
  t.mock.method(console, "error", () => {});
  const inputs = Array.from({ length: 51 }, (_, index) => item(`file-${index}.ts`, 0, index));
  let unexpected = "unrequested.ts";
  const mock = mockDatabase(t, async (paths) =>
    json([row(unexpected), ...paths.slice(0, 1).map((path) => row(path, 1))]),
  );
  let result = await persistRepositoryChunks(repositoryId, inputs);

  assert.equal(result.ok ? undefined : result.statusCode, 500);
  assert.equal(result.data.failedChunks[0].reason, "lookup_failed");
  assert.equal(mock.lookups.length, 1);
  assert.equal(mock.writes.length, 0);
  unexpected = "file-50.ts";
  result = await persistRepositoryChunks(repositoryId, inputs);
  assert.equal(result.ok ? undefined : result.statusCode, 500);
  assert.equal(result.data.failedChunks[0].reason, "lookup_failed");
  assert.equal(mock.lookups.length, 2);
  assert.equal(mock.writes.length, 0);
});

test("rejects invalid mappings, chunk metadata, duplicate identities and invalid vectors before database calls", async (t) => {
  const mock = mockDatabase(t, async (paths) => json(paths.map((path) => row(path))));
  const invalid: RepositoryChunkEmbedding[] = [];
  const mismatch = item();

  mismatch.chunk.filePath = "other.ts";
  invalid.push(mismatch);
  const wrongType = item();

  wrongType.file.entry.type = "tree";
  invalid.push(wrongType);
  const badIndex = item();

  badIndex.chunk.chunkIndex = -1;
  invalid.push(badIndex);
  const badLines = item();

  badLines.chunk.endLine = 0;
  invalid.push(badLines);
  const badLanguage = item();

  badLanguage.chunk.language = "";
  invalid.push(badLanguage);
  for (const value of invalid) {
    const result = await persistRepositoryChunks(repositoryId, [value]);

    assert.equal(result.ok, false);
    assert.equal(mock.lookups.length, 0);
  }

  for (const embedding of [
    [],
    vector().slice(1),
    [...vector(), 0],
    vector().map((value, index) => (index === 1 ? NaN : value)),
    Array(768).fill(0),
  ]) {
    const value = item();

    value.embedding = embedding;
    const result = await persistRepositoryChunks(repositoryId, [value]);

    assert.equal(result.data.failedChunks[0].reason, "invalid_vector");
  }

  const duplicate = await persistRepositoryChunks(repositoryId, [
    item("src/a.ts", 0, 0),
    item("src/a.ts", 0, 1),
  ]);

  assert.equal(duplicate.ok, false);
  assert.deepEqual(
    duplicate.data.failedChunks.map((entry) => entry.reason),
    ["duplicate_chunk", "duplicate_chunk"],
  );
  assert.equal(mock.lookups.length, 0);
  assert.equal(mock.writes.length, 0);
});

test("rejects different paths that resolve to the same database chunk identity before writing", async (t) => {
  const mock = mockDatabase(t, async () => json([row("a.ts", 1), row("b.ts", 1)]));
  const result = await persistRepositoryChunks(repositoryId, [
    item("a.ts", 0, 0),
    item("b.ts", 0, 1),
  ]);

  assert.equal(result.ok ? undefined : result.statusCode, 409);
  assert.deepEqual(
    result.data.failedChunks.map((entry) => entry.reason),
    ["duplicate_chunk", "duplicate_chunk"],
  );
  assert.equal(mock.writes.length, 0);
});

test("handles empty inputs and invalid repository IDs without database calls", async (t) => {
  const mock = mockDatabase(t, async () => json([]));

  assert.deepEqual(await persistRepositoryChunks(repositoryId, []), {
    ok: true,
    data: { persistedChunks: [], failedChunks: [] },
  });
  const result = await persistRepositoryChunks("invalid", [item()]);

  assert.equal(result.ok ? undefined : result.statusCode, 400);
  assert.equal(result.data.failedChunks[0].reason, "invalid_repository_id");
  assert.equal(mock.lookups.length, 0);
  assert.equal(mock.writes.length, 0);
});

test("bounds file lookups and chunk upserts and preserves input order", async (t) => {
  const inputs = Array.from({ length: 205 }, (_, index) => item(`file-${index}.ts`, 0, index));
  const mock = mockDatabase(t, async (paths) =>
    json(paths.map((path) => row(path, Number(path.slice(5, -3)) + 1))),
  );
  const result = await persistRepositoryChunks(repositoryId, inputs);

  assert.equal(result.ok, true);
  assert.deepEqual(
    mock.lookups.map((paths) => paths.length),
    [50, 50, 50, 50, 5],
  );
  assert.deepEqual(
    mock.writes.map((rows) => rows.length),
    [REPOSITORY_CHUNKS_BATCH_SIZE, REPOSITORY_CHUNKS_BATCH_SIZE, 5],
  );
  assert.deepEqual(
    result.data.persistedChunks.map((entry) => entry.inputIndex),
    inputs.map((entry) => entry.inputIndex),
  );
});

test("reports confirmed writes and failures after a partial database failure without retrying or exposing details", async (t) => {
  const diagnostics: unknown[][] = [];

  t.mock.method(console, "error", (...args: unknown[]) => {
    diagnostics.push(args);
  });
  const inputs = Array.from({ length: 205 }, (_, index) => item(`file-${index}.ts`, 0, index));
  const mock = mockDatabase(
    t,
    async (paths) => json(paths.map((path) => row(path, Number(path.slice(5, -3)) + 1))),
    async (rows, call) =>
      call === 1
        ? json({ code: "XX000", message: "sensitive source synthetic-test-secret" }, 500)
        : json(written(rows)),
  );
  const result = await persistRepositoryChunks(repositoryId, inputs);

  assert.equal(result.ok, false);
  assert.equal(result.ok ? undefined : result.statusCode, 500);
  assert.equal(result.data.persistedChunks.length, 105);
  assert.deepEqual(
    result.data.failedChunks.map((entry) => entry.inputIndex),
    Array.from({ length: 100 }, (_, index) => index + 100),
  );
  assert.equal(result.data.failedChunks[0].reason, "database_write_failed");
  assert.equal(mock.writes.length, 3);
  assert.deepEqual(diagnostics, [
    ["Failed to persist repository chunks.", { repositoryId, stage: "write", code: "XX000" }],
  ]);
  assert.equal(JSON.stringify(diagnostics).includes("sensitive"), false);
});

test("reports unconfirmed rows and rejects malformed lookup and write responses", async (t) => {
  t.mock.method(console, "error", () => {});
  let lookupRows: unknown = null;
  const mock = mockDatabase(
    t,
    async () => json(lookupRows),
    async (rows) => json(written(rows).slice(0, 1)),
  );
  let result = await persistRepositoryChunks(repositoryId, [
    item("a.ts", 0, 0),
    item("b.ts", 0, 1),
  ]);

  assert.equal(result.ok ? undefined : result.statusCode, 500);
  assert.equal(result.data.failedChunks[0].reason, "lookup_failed");
  assert.equal(mock.writes.length, 0);

  lookupRows = [row("a.ts", 1), row("b.ts", 2)];
  result = await persistRepositoryChunks(repositoryId, [item("a.ts", 0, 0), item("b.ts", 0, 1)]);
  assert.equal(result.ok, false);
  assert.equal(result.data.persistedChunks.length, 1);
  assert.deepEqual(
    result.data.failedChunks.map((entry) => [entry.inputIndex, entry.reason]),
    [[1, "unconfirmed_write"]],
  );
});

test("keeps confirmed rows when another returned row is malformed or duplicated", async (t) => {
  const diagnostics: unknown[][] = [];

  t.mock.method(console, "error", (...args: unknown[]) => {
    diagnostics.push(args);
  });
  const mock = mockDatabase(
    t,
    async (paths) => json(paths.map((path) => row(path, path === "a.ts" ? 1 : 2))),
    async (rows) => {
      const response = written(rows);

      return json([response[0], response[0], { chunk_id: "invalid" }]);
    },
  );
  const result = await persistRepositoryChunks(repositoryId, [
    item("a.ts", 0, 0),
    item("b.ts", 0, 1),
  ]);

  assert.equal(result.ok, false);
  assert.deepEqual(
    result.data.persistedChunks.map((entry) => entry.inputIndex),
    [0],
  );
  assert.deepEqual(
    result.data.failedChunks.map((entry) => [entry.inputIndex, entry.reason]),
    [[1, "unconfirmed_write"]],
  );
  assert.equal(mock.writes.length, 1);
  assert.deepEqual(diagnostics, [
    ["Failed to persist repository chunks.", { repositoryId, stage: "write", code: undefined }],
    ["Failed to persist repository chunks.", { repositoryId, stage: "write", code: undefined }],
  ]);
});

test("treats a thrown lookup or write as a safe failure and retains prior confirmed batches", async (t) => {
  const diagnostics: unknown[][] = [];

  t.mock.method(console, "error", (...args: unknown[]) => {
    diagnostics.push(args);
  });
  const inputs = Array.from({ length: 101 }, (_, index) => item(`file-${index}.ts`, 0, index));
  let failLookup = true;
  const mock = mockDatabase(
    t,
    async (paths) => {
      if (failLookup) {
        throw new Error("sensitive source synthetic-test-secret");
      }

      return json(paths.map((path) => row(path, Number(path.slice(5, -3)) + 1)));
    },
    async (_rows, call) => {
      if (call === 1) {
        throw new Error("sensitive source synthetic-test-secret");
      }

      return json(written(_rows));
    },
  );
  const lookupResult = await persistRepositoryChunks(repositoryId, inputs);

  assert.equal(lookupResult.data.failedChunks[0].reason, "lookup_failed");
  assert.equal(mock.writes.length, 0);
  failLookup = false;
  const writeResult = await persistRepositoryChunks(repositoryId, inputs);

  assert.equal(writeResult.ok, false);
  assert.equal(writeResult.data.persistedChunks.length, 100);
  assert.deepEqual(
    writeResult.data.failedChunks.map((entry) => [entry.inputIndex, entry.reason]),
    [[100, "database_write_failed"]],
  );
  assert.equal(JSON.stringify(diagnostics).includes("sensitive"), false);
});

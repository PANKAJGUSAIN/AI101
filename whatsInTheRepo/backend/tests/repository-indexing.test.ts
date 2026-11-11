import assert from "node:assert/strict";
import { test } from "node:test";

import type { TestContext } from "node:test";
import type { RepositoryTreeEntry } from "../src/services/github";
import type {
  EmbeddingBatch,
  EmbeddingPreparationResult,
  FileProcessingSuccess,
  RepositoryChunkEmbedding,
  RepositoryEmbeddingResult,
  RepositoryFilesProcessingResult,
} from "../src/services/rag";
import type {
  RepositoryIndexingDependencies,
  RepositoryIndexingState,
} from "../src/services/repositories/types";

process.env.SUPABASE_URL = "https://example.supabase.co";
process.env.SUPABASE_SECRET_KEY = "synthetic-test-secret";

const { createRepositoryIndexingService } =
  require("../src/services/repositories/indexing") as typeof import("../src/services/repositories/indexing");
const { claimRepositoryIndexing, updateRepositoryIndexing } =
  require("../src/services/repositories/store") as typeof import("../src/services/repositories/store");

const repositoryId = "123e4567-e89b-42d3-a456-426614174000";
const entry: RepositoryTreeEntry = { path: "src/a.ts", type: "blob", sha: "sha-a", size: 1 };
const file = { entry, score: 1, reasons: ["synthetic"] };
const chunk = {
  filePath: entry.path,
  language: "typescript",
  content: "x",
  chunkIndex: 0,
  startLine: 1,
  endLine: 1,
  sizeBytes: 1,
};
const processed: FileProcessingSuccess = {
  ok: true,
  file,
  sizeBytes: 1,
  strategy: "text",
  chunks: [chunk],
  embeddingInputs: ["x"],
};
const batch: EmbeddingBatch = {
  inputs: [{ inputIndex: 0, text: "x", estimatedTokens: 1 }],
  totalEstimatedTokens: 1,
};
const preparation: EmbeddingPreparationResult = {
  batches: [batch],
  inputToChunk: new Map([[0, { file, chunk }]]),
  rejectedInputs: [],
};
const embedding: RepositoryChunkEmbedding = { inputIndex: 0, file, chunk, embedding: [1] };
const execution: RepositoryEmbeddingResult = {
  indexingOperationId: "op",
  embeddings: [embedding],
  failedChunks: [],
  rejectedInputs: [],
};

function setup(overrides: Partial<RepositoryIndexingDependencies> = {}) {
  const calls: string[] = [];
  const states: RepositoryIndexingState[] = [];
  const dependencies: RepositoryIndexingDependencies = {
    claimRepositoryIndexing: async () => {
      calls.push("claim");

      return { ok: true, claimed: true };
    },
    updateRepositoryIndexing: async (_id, state) => {
      calls.push(String(state.indexingStage));
      states.push(state as RepositoryIndexingState);

      return true;
    },
    prepareRepositoryFiles: () => {
      calls.push("prepareFiles");

      return { selectedFiles: [file], deferredFiles: [], excludedFiles: [], totalSelectedBytes: 1 };
    },
    processRepositoryFiles: async () => {
      calls.push("processFiles");

      return {
        processedFiles: [processed],
        failedFiles: [],
        deferredFiles: [],
        totalProcessedBytes: 1,
      };
    },
    prepareRepositoryEmbeddings: () => {
      calls.push("prepareEmbeddings");

      return preparation;
    },
    executeRepositoryEmbeddings: async () => {
      calls.push("executeEmbeddings");

      return execution;
    },
    persistRepositoryChunks: async () => {
      calls.push("persistChunks");

      return {
        ok: true,
        data: {
          persistedChunks: [
            {
              inputIndex: 0,
              fileId: "file",
              filePath: entry.path,
              chunkIndex: 0,
              chunkId: "chunk",
            },
          ],
          failedChunks: [],
        },
      };
    },
    budget: { maxFiles: 50, maxFileSizeBytes: 100, maxTotalSizeBytes: 100 },
    ...overrides,
  };

  return { calls, states, service: createRepositoryIndexingService(dependencies) };
}

test("claims once and runs the existing RAG components in order with stage-based progress", async () => {
  const { service, calls, states } = setup();

  await service(repositoryId, "owner", "repo", [entry]);
  assert.deepEqual(calls, [
    "claim",
    "prepareFiles",
    "processing_files",
    "processFiles",
    "preparing_embeddings",
    "prepareEmbeddings",
    "generating_embeddings",
    "executeEmbeddings",
    "persisting_chunks",
    "persistChunks",
    "completed",
  ]);
  assert.deepEqual(states, [
    {
      indexingStatus: "indexing",
      indexingStage: "processing_files",
      indexingProgress: 30,
      indexingError: null,
    },
    {
      indexingStatus: "indexing",
      indexingStage: "preparing_embeddings",
      indexingProgress: 50,
      indexingError: null,
    },
    {
      indexingStatus: "indexing",
      indexingStage: "generating_embeddings",
      indexingProgress: 70,
      indexingError: null,
    },
    {
      indexingStatus: "indexing",
      indexingStage: "persisting_chunks",
      indexingProgress: 85,
      indexingError: null,
    },
    {
      indexingStatus: "completed",
      indexingStage: "completed",
      indexingProgress: 100,
      indexingError: null,
    },
  ]);
});

test("does not run RAG when the atomic claim is unavailable", async () => {
  for (const claim of [
    { ok: true, claimed: false } as const,
    { ok: false, statusCode: 500, message: "safe" } as const,
  ]) {
    const calls: string[] = [];
    const { service } = setup({
      claimRepositoryIndexing: async () => {
        calls.push("claim");

        return claim;
      },
    });

    await service(repositoryId, "owner", "repo", [entry]);
    assert.deepEqual(calls, ["claim"]);
  }
});

test("completes empty eligible repositories and fails when all eligible work was deferred", async () => {
  const empty = setup({
    prepareRepositoryFiles: () => ({
      selectedFiles: [],
      deferredFiles: [],
      excludedFiles: [],
      totalSelectedBytes: 0,
    }),
  });

  await empty.service(repositoryId, "owner", "repo", []);
  assert.deepEqual(empty.states.at(-1), {
    indexingStatus: "completed",
    indexingStage: "completed",
    indexingProgress: 100,
    indexingError: null,
  });
  assert.equal(empty.calls.includes("processFiles"), false);

  const deferred = setup({
    prepareRepositoryFiles: () => ({
      selectedFiles: [],
      deferredFiles: [{ file, reason: "file_count_limit" }],
      excludedFiles: [],
      totalSelectedBytes: 0,
    }),
  });

  await deferred.service(repositoryId, "owner", "repo", [entry]);
  assert.equal(deferred.states.at(-1)?.indexingStatus, "failed");
  assert.equal(deferred.calls.includes("processFiles"), false);
});

test("reports partial when usable chunks persist but selected work fails or is deferred", async () => {
  const processing: RepositoryFilesProcessingResult = {
    processedFiles: [processed],
    failedFiles: [
      { ok: false, file, stage: "processing", reason: "unexpected_error", message: "safe" },
    ],
    deferredFiles: [{ file, reason: "total_size_limit" }],
    totalProcessedBytes: 1,
  };
  const { service, states } = setup({ processRepositoryFiles: async () => processing });

  await service(repositoryId, "owner", "repo", [entry]);
  assert.deepEqual(states.at(-1), {
    indexingStatus: "partial",
    indexingStage: "partial",
    indexingProgress: 100,
    indexingError: "Some repository chunks could not be indexed.",
  });
});

test("reports failed when no usable chunks are persisted and preserves safe errors", async (t) => {
  t.mock.method(console, "error", () => {});
  const noProcessing = setup({
    processRepositoryFiles: async () => ({
      processedFiles: [],
      failedFiles: [],
      deferredFiles: [],
      totalProcessedBytes: 0,
    }),
  });

  await noProcessing.service(repositoryId, "owner", "repo", [entry]);
  assert.equal(noProcessing.states.at(-1)?.indexingStatus, "failed");
  assert.equal(noProcessing.calls.includes("executeEmbeddings"), false);

  const noPersistence = setup({
    persistRepositoryChunks: async () => ({
      ok: false,
      statusCode: 500,
      message: "safe persistence failure",
      data: { persistedChunks: [], failedChunks: [] },
    }),
  });

  await noPersistence.service(repositoryId, "owner", "repo", [entry]);
  assert.deepEqual(noPersistence.states.at(-1), {
    indexingStatus: "failed",
    indexingStage: "failed",
    indexingProgress: 85,
    indexingError: "safe persistence failure",
  });

  const thrown = setup({
    executeRepositoryEmbeddings: async () => {
      throw new Error("sensitive source");
    },
  });

  await thrown.service(repositoryId, "owner", "repo", [entry]);
  assert.deepEqual(thrown.states.at(-1), {
    indexingStatus: "failed",
    indexingStage: "failed",
    indexingProgress: 70,
    indexingError: "Repository indexing failed unexpectedly.",
  });
});

test("persists partial confirmation and stops safely when indexing status updates fail", async (t) => {
  t.mock.method(console, "error", () => {});
  const partial = setup({
    persistRepositoryChunks: async () => ({
      ok: false,
      statusCode: 500,
      message: "safe",
      data: {
        persistedChunks: [
          { inputIndex: 0, fileId: "file", filePath: entry.path, chunkIndex: 0, chunkId: "chunk" },
        ],
        failedChunks: [{ inputIndex: 1, reason: "database_write_failed", message: "safe" }],
      },
    }),
  });

  await partial.service(repositoryId, "owner", "repo", [entry]);
  assert.equal(partial.states.at(-1)?.indexingStatus, "partial");

  const failedUpdate = setup({
    updateRepositoryIndexing: async (_id, state) => state.indexingStage !== "processing_files",
  });

  await failedUpdate.service(repositoryId, "owner", "repo", [entry]);
  assert.equal(failedUpdate.calls.includes("processFiles"), false);
});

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

test("claims atomically and updates only indexing fields", async (t) => {
  const calls: { body: Record<string, unknown>; query: URLSearchParams }[] = [];
  let claim = true;
  let fail = false;

  t.mock.method(console, "error", () => {});
  mockDatabase(t, async (url, init) => {
    assert.equal(init?.method, "PATCH");
    assert.equal(url.pathname, "/rest/v1/repositories");
    calls.push({ body: JSON.parse(String(init?.body)), query: url.searchParams });
    if (fail) {
      return new Response(JSON.stringify({ code: "XX000", message: "sensitive" }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify(claim ? { repository_id: repositoryId } : []), {
      headers: { "Content-Type": "application/json" },
    });
  });
  assert.deepEqual(await claimRepositoryIndexing(repositoryId), { ok: true, claimed: true });
  assert.equal(calls[0].query.get("indexing_status"), "eq.pending");
  assert.deepEqual(calls[0].body, {
    indexing_status: "indexing",
    indexing_stage: "preparing_files",
    indexing_progress: 10,
    indexing_error: null,
  });
  claim = false;
  assert.deepEqual(await claimRepositoryIndexing(repositoryId), { ok: true, claimed: false });
  claim = true;
  assert.equal(
    await updateRepositoryIndexing(repositoryId, {
      indexingStatus: "partial",
      indexingStage: "partial",
      indexingProgress: 100,
      indexingError: "safe",
    }),
    true,
  );
  assert.deepEqual(calls[2].body, {
    indexing_status: "partial",
    indexing_stage: "partial",
    indexing_progress: 100,
    indexing_error: "safe",
  });
  assert.equal(calls[2].query.has("indexing_status"), false);
  fail = true;
  assert.deepEqual(await claimRepositoryIndexing(repositoryId), {
    ok: false,
    statusCode: 500,
    message: "Unable to persist repository indexing status.",
  });
});

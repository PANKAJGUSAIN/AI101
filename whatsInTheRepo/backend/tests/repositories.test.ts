import assert from "node:assert/strict";
import { test } from "node:test";

import type { TestContext } from "node:test";
import type { RepositoryTreeEntry } from "../src/services/github";
import type { RepositoryRecord } from "../src/services/repositories/types";

process.env.SUPABASE_URL = "https://example.supabase.co";
process.env.SUPABASE_SECRET_KEY = "synthetic-test-secret";

const { createRepository, getRepositoryInitializationStatus } =
  require("../src/services/repositories/service") as typeof import("../src/services/repositories/service");
const { insertRepositoryFiles, updateRepository } =
  require("../src/services/repositories/store") as typeof import("../src/services/repositories/store");

const repositoryUrl = "https://github.com/owner/repo";
const metadata = {
  name: "repo",
  full_name: "owner/repo",
  description: null,
  default_branch: "main",
  language: null,
  stargazers_count: 0,
  forks_count: 0,
  visibility: "public",
  html_url: repositoryUrl,
};
const treeEntry = { path: "README.md", type: "blob", sha: "file-sha" };
const persistenceMessage = "Unable to persist repository initialization. Please try again.";
const sensitiveMessage = "sensitive database detail synthetic-test-secret";

function record(): RepositoryRecord {
  return {
    repositoryId: "123e4567-e89b-42d3-a456-426614174000",
    owner: "owner",
    name: "repo",
    repositoryUrl,
    createdAt: "2026-01-01T00:00:00.000Z",
    status: "initializing",
    currentStage: "fetching_metadata",
    progress: 50,
    repository: null,
    treeSha: null,
    flatTree: null,
    tree: null,
    treeTruncated: false,
  };
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function mockFetch(
  t: TestContext,
  handler: (url: URL, init?: RequestInit) => Promise<Response>,
): void {
  t.mock.method(global, "fetch", (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
    );

    return handler(url, init);
  });
}

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((complete) => {
    resolve = complete;
  });

  return { promise, resolve };
}

async function flushInitialization(): Promise<void> {
  await new Promise<void>((resolve) => setImmediate(resolve));
  await new Promise<void>((resolve) => setImmediate(resolve));
}

function fileEntries(count: number): RepositoryTreeEntry[] {
  return Array.from({ length: count }, (_, index) => ({
    path: `file-${index}`,
    type: "blob",
    sha: `sha-${index}`,
    size: index,
  }));
}

type FileRequest = {
  method: string | undefined;
  filter: string | null;
  select: string | null;
  body: unknown;
};

function mockRepositoryFiles(
  t: TestContext,
  handler: (request: FileRequest, index: number) => Promise<Response>,
): FileRequest[] {
  const requests: FileRequest[] = [];

  mockFetch(t, async (url, init) => {
    assert.equal(url.pathname, "/rest/v1/repository_files");
    const request = {
      method: init?.method,
      filter: url.searchParams.get("repository_id"),
      select: url.searchParams.get("select"),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    };

    requests.push(request);

    return handler(request, requests.length - 1);
  });

  return requests;
}

function emptyResponse(status = 201): Response {
  return new Response(null, { status });
}

type WorkflowOptions = {
  failCreate?: boolean;
  githubFailure?: "metadata" | "sha" | "tree";
  truncated?: boolean;
  invalidTree?: boolean;
  emptyTree?: boolean;
  unexpected?: boolean;
  failStage?: string;
  failFallback?: boolean;
  pauseStage?: string;
  failFiles?: boolean;
  pauseFiles?: boolean;
  pauseIndexingClaim?: boolean;
};

function mockWorkflow(t: TestContext, options: WorkflowOptions = {}) {
  const updates: Record<string, unknown>[] = [];
  const githubCalls: string[] = [];
  const diagnostics: unknown[][] = [];
  const fileRequests: FileRequest[] = [];
  const indexingClaims: Record<string, unknown>[] = [];
  const events: string[] = [];
  const paused = deferred<void>();
  const pending = deferred<Response>();
  const filesPaused = deferred<void>();
  const pendingFiles = deferred<Response>();
  const indexingClaimPaused = deferred<void>();
  const pendingIndexingClaim = deferred<Response>();
  let id = "";
  let databaseRecord: Record<string, unknown> | undefined;

  t.mock.method(console, "error", (...args: unknown[]) => {
    diagnostics.push(args);
  });
  mockFetch(t, async (url, init) => {
    if (url.hostname === "example.supabase.co") {
      if (url.pathname === "/rest/v1/repository_files") {
        const request = {
          method: init?.method,
          filter: url.searchParams.get("repository_id"),
          select: url.searchParams.get("select"),
          body: init?.body ? JSON.parse(String(init.body)) : undefined,
        };

        fileRequests.push(request);
        if (request.method === "GET") {
          const entries = fileRequests
            .filter((fileRequest) => fileRequest.method === "POST")
            .flatMap((fileRequest) => (Array.isArray(fileRequest.body) ? fileRequest.body : []))
            .map(({ path, type, sha, size }) => ({ path, type, sha, size }));

          return json(entries);
        }

        if (request.method === "DELETE") {
          events.push("cleanup");
          assert.equal(request.filter, `eq.${id}`);

          return emptyResponse(204);
        }

        assert.equal(request.method, "POST");
        assert.equal(request.filter, null);
        events.push("files");
        if (options.pauseFiles) {
          filesPaused.resolve();

          return pendingFiles.promise;
        }

        if (options.failFiles) {
          return json({ code: "XX000", message: sensitiveMessage }, 500);
        }

        return emptyResponse();
      }

      assert.equal(url.pathname, "/rest/v1/repositories");
      if (init?.method === "GET") {
        assert.equal(url.searchParams.get("repository_id"), `eq.${id}`);
        if (!databaseRecord) {
          return json([]);
        }

        const legacy = { ...databaseRecord };

        delete legacy.indexing_status;
        delete legacy.indexing_stage;
        delete legacy.indexing_progress;
        delete legacy.indexing_error;

        return json([legacy]);
      }

      const payload = JSON.parse(String(init?.body));

      if (init?.method === "POST") {
        id = payload.repository_id;
        events.push("create");
        if (options.failCreate) {
          return json({ code: "XX000", message: sensitiveMessage }, 500);
        }

        databaseRecord = { ...payload };

        return json({ repository_id: id }, 201);
      }

      assert.equal(init?.method, "PATCH");
      assert.equal(url.searchParams.get("repository_id"), `eq.${id}`);
      if ("indexing_status" in payload && !("current_stage" in payload)) {
        assert.equal(
          url.searchParams.get("select"),
          "repository_id,indexing_status,indexing_stage,indexing_progress,indexing_error",
        );
        indexingClaims.push(payload);
        if (options.pauseIndexingClaim) {
          indexingClaimPaused.resolve();

          return pendingIndexingClaim.promise;
        }

        return json([]);
      }

      assert.equal(url.searchParams.get("select"), "repository_id");
      updates.push(payload);
      const stage = String(payload.current_stage);

      events.push(stage);
      if (stage === options.pauseStage) {
        paused.resolve();
        const response = await pending.promise;

        if (response.ok) {
          databaseRecord = { ...databaseRecord, ...payload };
        }

        return response;
      }

      if (stage === options.failStage || (stage === "failed" && options.failFallback)) {
        return json({ code: "XX000", message: sensitiveMessage }, 500);
      }

      databaseRecord = { ...databaseRecord, ...payload };

      return json({ repository_id: id });
    }

    assert.equal(url.hostname, "api.github.com");
    if (url.pathname.includes("/commits/")) {
      githubCalls.push("sha");

      return options.githubFailure === "sha"
        ? json({}, 404)
        : json({ commit: { tree: { sha: "tree-sha" } } });
    }

    if (url.pathname.includes("/git/trees/")) {
      githubCalls.push("tree");
      if (options.githubFailure === "tree") {
        return json({}, 404);
      }

      return json({
        tree: options.invalidTree
          ? [{ path: "missing/file.txt", type: "blob", sha: "file-sha" }]
          : options.emptyTree
            ? []
            : [treeEntry],
        truncated: options.truncated ?? false,
      });
    }

    githubCalls.push("metadata");
    if (options.githubFailure === "metadata") {
      return json({}, 404);
    }

    if (options.unexpected) {
      const response = json(metadata);

      t.mock.method(response, "json", async () => {
        return Object.defineProperty({ ...metadata }, "default_branch", {
          get() {
            throw new Error("unexpected GitHub data");
          },
        });
      });

      return response;
    }

    return json(metadata);
  });

  return {
    updates,
    githubCalls,
    diagnostics,
    fileRequests,
    indexingClaims,
    events,
    paused,
    pending,
    filesPaused,
    pendingFiles,
    indexingClaimPaused,
    pendingIndexingClaim,
    get id() {
      return id;
    },
    get databaseRecord() {
      return databaseRecord;
    },
  };
}

async function start(): Promise<string> {
  const result = await createRepository({ repositoryUrl });

  assert.ok(result.ok);

  return result.data.repositoryId;
}

test("initial creation still persists before scheduling and rejects invalid URLs", async (t) => {
  const workflow = mockWorkflow(t);

  assert.deepEqual(await createRepository({ repositoryUrl: "http://github.com/owner/repo" }), {
    ok: false,
    statusCode: 400,
    message: "repositoryUrl must be a valid HTTPS GitHub repository URL.",
  });
  const id = await start();

  assert.equal(workflow.id, id);
  assert.equal(workflow.databaseRecord?.progress, 50);
  await flushInitialization();
  assert.equal(workflow.databaseRecord?.status, "completed");
});

test("starts indexing in the background only after successful initialization and keeps browsing available", async (t) => {
  const workflow = mockWorkflow(t);
  const id = await start();

  await flushInitialization();
  assert.equal(workflow.databaseRecord?.status, "completed");
  assert.deepEqual(workflow.indexingClaims, [
    {
      indexing_status: "indexing",
      indexing_stage: "preparing_files",
      indexing_progress: 10,
      indexing_error: null,
    },
  ]);
  const status = await getRepositoryInitializationStatus(id);

  assert.ok(status.ok);
  assert.equal(status.data.status, "completed");
  assert.ok(status.data.tree);
});

test("does not start indexing when final initialization persistence fails", async (t) => {
  const failed = mockWorkflow(t, { failStage: "completed" });

  await start();
  await flushInitialization();
  assert.deepEqual(failed.indexingClaims, []);
});

test("does not block workspace status while the indexing claim is pending", async (t) => {
  const workflow = mockWorkflow(t, { pauseIndexingClaim: true });
  const id = await start();

  await workflow.indexingClaimPaused.promise;
  const status = await getRepositoryInitializationStatus(id);

  assert.ok(status.ok);
  assert.equal(status.data.status, "completed");
  assert.ok(status.data.tree);
  workflow.pendingIndexingClaim.resolve(json([]));
  await flushInitialization();
});

test("initial database insertion failure returns 500 and never schedules initialization", async (t) => {
  const workflow = mockWorkflow(t, { failCreate: true });

  assert.deepEqual(await createRepository({ repositoryUrl }), {
    ok: false,
    statusCode: 500,
    message: "Unable to create repository. Please try again later.",
  });
  await flushInitialization();
  assert.deepEqual(workflow.events, ["create"]);
  assert.deepEqual(workflow.githubCalls, []);
  assert.deepEqual(workflow.fileRequests, []);
  assert.deepEqual(workflow.updates, []);
  assert.equal(workflow.databaseRecord, undefined);
});

test("updates only mutable columns and verifies the ID", async (t) => {
  const repository = record();
  let result: "success" | "error" | "mismatch" | "missing" | "exception" = "success";
  let payload: unknown;

  mockFetch(t, async (url, init) => {
    assert.equal(url.pathname, "/rest/v1/repositories");
    assert.equal(url.searchParams.get("repository_id"), `eq.${repository.repositoryId}`);
    assert.equal(url.searchParams.get("select"), "repository_id");
    assert.equal(init?.method, "PATCH");
    payload = JSON.parse(String(init?.body));
    if (result === "exception") {
      throw new Error(sensitiveMessage);
    }

    if (result === "error") {
      return json({ code: "XX000", message: sensitiveMessage }, 500);
    }

    if (result === "mismatch") {
      return json({ repository_id: "different-id" });
    }

    if (result === "missing") {
      return json({});
    }

    return json({ repository_id: repository.repositoryId });
  });

  const update = {
    ...repository,
    status: "completed" as const,
    currentStage: "completed" as const,
    progress: 100,
    repository: {
      name: "repo",
      fullName: "owner/repo",
      description: null,
      defaultBranch: "main",
      language: null,
      stargazersCount: 0,
      forksCount: 0,
      visibility: "public",
      htmlUrl: repositoryUrl,
    },
    treeSha: "tree-sha",
    treeTruncated: true,
    error: "example error",
    flatTree: [{ path: "README.md", type: "blob" as const, sha: "file-sha" }],
    tree: [{ name: "README.md", path: "README.md", type: "file" as const, sha: "file-sha" }],
  };

  assert.equal(await updateRepository(update), true);
  assert.deepEqual(payload, {
    status: "completed",
    current_stage: "completed",
    progress: 100,
    repository_metadata: update.repository,
    tree_sha: "tree-sha",
    tree_truncated: true,
    error: "example error",
  });

  assert.equal(await updateRepository({ ...update, error: undefined }), true);
  assert.equal((payload as Record<string, unknown>).error, null);
  for (const scenario of ["error", "mismatch", "missing", "exception"] as const) {
    result = scenario;
    assert.equal(await updateRepository(update), false);
  }
});

test("awaits persistence before fetching the next stage", async (t) => {
  const workflow = mockWorkflow(t, { pauseStage: "fetching_file_tree" });
  const id = await start();

  await workflow.paused.promise;
  assert.equal(workflow.databaseRecord?.current_stage, "fetching_tree_sha");
  assert.equal(workflow.databaseRecord?.progress, 70);
  assert.deepEqual(workflow.githubCalls, ["metadata", "sha"]);

  workflow.pending.resolve(json({ repository_id: id }));
  await flushInitialization();
  assert.equal(workflow.databaseRecord?.status, "completed");
  assert.deepEqual(workflow.githubCalls, ["metadata", "sha", "tree"]);
  assert.deepEqual(
    workflow.updates.map((payload) => payload.progress),
    [70, 80, 90, 95, 100],
  );
});

test("persists completion after file insertion and exposes the nested tree from database entries", async (t) => {
  const workflow = mockWorkflow(t);
  const id = await start();

  await flushInitialization();
  assert.deepEqual(
    workflow.updates.map((payload) => [payload.current_stage, payload.progress]),
    [
      ["fetching_tree_sha", 70],
      ["fetching_file_tree", 80],
      ["building_file_tree", 90],
      ["storing_repository", 95],
      ["completed", 100],
    ],
  );
  assert.ok(workflow.updates.every((payload) => !("flat_tree" in payload) && !("tree" in payload)));
  assert.equal(workflow.updates[3].status, "initializing");
  assert.equal(workflow.updates[4].status, "completed");
  assert.deepEqual(workflow.events, [
    "create",
    "fetching_tree_sha",
    "fetching_file_tree",
    "building_file_tree",
    "storing_repository",
    "files",
    "completed",
  ]);
  assert.deepEqual(workflow.fileRequests, [
    {
      method: "POST",
      filter: null,
      select: null,
      body: [{ repository_id: id, path: "README.md", type: "blob", sha: "file-sha", size: null }],
    },
  ]);
  const status = await getRepositoryInitializationStatus(id);

  assert.ok(status.ok);
  assert.equal(status.data.status, "completed");
  assert.equal(status.data.currentStage, "completed");
  assert.equal(status.data.progress, 100);
  assert.deepEqual(status.data.tree, [
    {
      name: "README.md",
      path: "README.md",
      type: "file",
      sha: "file-sha",
    },
  ]);
});

test("awaits file insertion and final persistence before completing in the database", async (t) => {
  const workflow = mockWorkflow(t, { pauseFiles: true, pauseStage: "completed" });
  const id = await start();

  await workflow.filesPaused.promise;
  assert.deepEqual(
    workflow.updates.map((payload) => payload.progress),
    [70, 80, 90, 95],
  );
  assert.equal(workflow.databaseRecord?.status, "initializing");
  assert.equal(workflow.databaseRecord?.current_stage, "storing_repository");
  assert.equal(workflow.databaseRecord?.progress, 95);

  workflow.pendingFiles.resolve(emptyResponse());
  await workflow.paused.promise;
  assert.deepEqual(
    workflow.updates.map((payload) => payload.progress),
    [70, 80, 90, 95, 100],
  );
  assert.equal(workflow.databaseRecord?.status, "initializing");
  assert.equal(workflow.databaseRecord?.progress, 95);

  workflow.pending.resolve(json({ repository_id: id }));
  await flushInitialization();
  assert.equal(workflow.databaseRecord?.status, "completed");
  assert.equal(workflow.databaseRecord?.progress, 100);
});

test("file insertion failure persists failed at 95% and cleans up", async (t) => {
  const workflow = mockWorkflow(t, { failFiles: true });
  const id = await start();

  await flushInitialization();
  assert.deepEqual(workflow.events, [
    "create",
    "fetching_tree_sha",
    "fetching_file_tree",
    "building_file_tree",
    "storing_repository",
    "files",
    "cleanup",
    "failed",
  ]);
  assert.deepEqual(
    workflow.fileRequests.map(({ method, filter }) => ({ method, filter })),
    [
      { method: "POST", filter: null },
      { method: "DELETE", filter: `eq.${id}` },
    ],
  );
  assert.deepEqual(workflow.updates.at(-1), {
    status: "failed",
    current_stage: "failed",
    progress: 95,
    repository_metadata: workflow.updates.at(-1)?.repository_metadata,
    tree_sha: "tree-sha",
    tree_truncated: false,
    error: "Unable to store repository files. Please try again.",
  });
  const status = await getRepositoryInitializationStatus(id);

  assert.ok(status.ok);
  assert.deepEqual(status.data, {
    repositoryId: id,
    status: "failed",
    currentStage: "failed",
    progress: 95,
    repository: workflow.updates.at(-1)?.repository_metadata,
    error: "Unable to store repository files. Please try again.",
  });
});

test("empty tree entries skip the database insertion and still persist completion", async (t) => {
  const workflow = mockWorkflow(t, { emptyTree: true });
  const id = await start();

  await flushInitialization();
  assert.deepEqual(workflow.fileRequests, []);
  assert.deepEqual(workflow.events, [
    "create",
    "fetching_tree_sha",
    "fetching_file_tree",
    "building_file_tree",
    "storing_repository",
    "completed",
  ]);
  assert.equal(workflow.updates.at(-1)?.status, "completed");
  assert.equal(workflow.updates.at(-1)?.progress, 100);
  assert.deepEqual(await getRepositoryInitializationStatus(id), {
    ok: true,
    data: {
      repositoryId: id,
      status: "completed",
      currentStage: "completed",
      progress: 100,
      repository: workflow.updates.at(-1)?.repository_metadata,
      tree: [],
    },
  });
});

test("final database update failure uses the last acknowledged state for fallback", async (t) => {
  const workflow = mockWorkflow(t, { failStage: "completed" });
  const id = await start();

  await flushInitialization();
  assert.deepEqual(workflow.events, [
    "create",
    "fetching_tree_sha",
    "fetching_file_tree",
    "building_file_tree",
    "storing_repository",
    "files",
    "completed",
    "failed",
  ]);
  assert.deepEqual(
    workflow.updates
      .slice(-2)
      .map((payload) => [payload.status, payload.current_stage, payload.progress, payload.error]),
    [
      ["completed", "completed", 100, null],
      ["failed", "failed", 95, persistenceMessage],
    ],
  );
  assert.equal(workflow.fileRequests.length, 1);
  const status = await getRepositoryInitializationStatus(id);

  assert.ok(status.ok);
  assert.equal(status.data.status, "failed");
  assert.equal(status.data.progress, 95);
  assert.equal(status.data.error, persistenceMessage);
  assert.deepEqual(workflow.diagnostics, [
    [
      "Failed to persist repository initialization update.",
      {
        repositoryId: id,
        currentStage: "completed",
      },
    ],
  ]);
});

test("final database update and fallback failures leave the last acknowledged database state at 95%", async (t) => {
  const workflow = mockWorkflow(t, { failStage: "completed", failFallback: true });
  const id = await start();

  await flushInitialization();
  assert.deepEqual(
    workflow.updates.slice(-2).map((payload) => [payload.current_stage, payload.progress]),
    [
      ["completed", 100],
      ["failed", 95],
    ],
  );
  assert.equal(workflow.fileRequests.length, 1);
  assert.equal(workflow.databaseRecord?.status, "initializing");
  assert.equal(workflow.databaseRecord?.current_stage, "storing_repository");
  assert.equal(workflow.databaseRecord?.progress, 95);
  assert.equal(workflow.databaseRecord?.error, null);
  assert.deepEqual(workflow.diagnostics, [
    [
      "Failed to persist repository initialization update.",
      { repositoryId: id, currentStage: "completed" },
    ],
    [
      "Failed to persist repository initialization failure.",
      { repositoryId: id, currentStage: "failed" },
    ],
  ]);
});

for (const [stage, progress, priorProgress, githubCalls] of [
  ["fetching_tree_sha", 70, 50, ["metadata"]],
  ["fetching_file_tree", 80, 70, ["metadata", "sha"]],
  ["building_file_tree", 90, 80, ["metadata", "sha", "tree"]],
  ["storing_repository", 95, 90, ["metadata", "sha", "tree"]],
] as const) {
  test(`stops initialization when persistence fails at ${progress}%`, async (t) => {
    const workflow = mockWorkflow(t, { failStage: stage });
    const id = await start();

    await flushInitialization();
    assert.deepEqual(workflow.githubCalls, githubCalls);
    assert.deepEqual(workflow.fileRequests, []);
    assert.deepEqual(workflow.updates.at(-2), {
      status: "initializing",
      current_stage: stage,
      progress,
      repository_metadata: workflow.updates.at(-2)?.repository_metadata,
      tree_sha: workflow.updates.at(-2)?.tree_sha,
      tree_truncated: false,
      error: null,
    });
    assert.deepEqual(workflow.updates.at(-1), {
      status: "failed",
      current_stage: "failed",
      progress: priorProgress,
      repository_metadata: workflow.updates.at(-1)?.repository_metadata,
      tree_sha: workflow.updates.at(-1)?.tree_sha,
      tree_truncated: false,
      error: persistenceMessage,
    });
    const status = await getRepositoryInitializationStatus(id);

    assert.ok(status.ok);
    assert.equal(status.data.status, "failed");
    assert.equal(status.data.progress, priorProgress);
    assert.equal(status.data.error, persistenceMessage);
    assert.equal(workflow.diagnostics.length, 1);
    assert.deepEqual(workflow.diagnostics[0], [
      "Failed to persist repository initialization update.",
      {
        repositoryId: id,
        currentStage: stage,
      },
    ]);
    assert.ok(!JSON.stringify(workflow.diagnostics).includes("synthetic-test-secret"));
  });
}

test("stops when both updates fail and leaves the last acknowledged database state", async (t) => {
  const workflow = mockWorkflow(t, { failStage: "fetching_tree_sha", failFallback: true });
  const id = await start();

  await flushInitialization();
  assert.deepEqual(workflow.githubCalls, ["metadata"]);
  assert.deepEqual(
    workflow.updates.map((payload) => payload.current_stage),
    ["fetching_tree_sha", "failed"],
  );
  assert.equal(workflow.databaseRecord?.status, "initializing");
  assert.equal(workflow.databaseRecord?.progress, 50);
  assert.equal(workflow.databaseRecord?.repository_metadata, null);
  assert.equal(workflow.diagnostics.length, 2);
  assert.deepEqual(workflow.diagnostics[1], [
    "Failed to persist repository initialization failure.",
    {
      repositoryId: id,
      currentStage: "failed",
    },
  ]);
  assert.ok(!JSON.stringify(workflow.diagnostics).includes(sensitiveMessage));
});

for (const [name, options, progress, message] of [
  [
    "metadata failure",
    { githubFailure: "metadata" },
    50,
    "GitHub repository was not found or is inaccessible.",
  ],
  [
    "tree SHA failure",
    { githubFailure: "sha" },
    70,
    "GitHub repository commit was not found or is inaccessible.",
  ],
  [
    "recursive tree failure",
    { githubFailure: "tree" },
    80,
    "GitHub repository tree was not found or is inaccessible.",
  ],
  [
    "truncated tree",
    { truncated: true },
    80,
    "GitHub returned an incomplete repository tree because the recursive tree response was truncated.",
  ],
  [
    "nested tree construction failure",
    { invalidTree: true },
    90,
    "Unable to build the nested repository structure from GitHub's file tree.",
  ],
  [
    "unexpected initialization failure",
    { unexpected: true },
    50,
    "Repository initialization failed unexpectedly. Please try again.",
  ],
] as const) {
  test(`persists ${name} and stops`, async (t) => {
    const workflow = mockWorkflow(t, options);

    await start();
    await flushInitialization();
    assert.equal(workflow.updates.at(-1)?.status, "failed");
    assert.equal(workflow.updates.at(-1)?.current_stage, "failed");
    assert.equal(workflow.updates.at(-1)?.progress, progress);
    assert.equal(workflow.updates.at(-1)?.error, message);
    assert.equal(
      workflow.updates.at(-1)?.tree_truncated,
      "truncated" in options && Boolean(options.truncated),
    );
    assert.equal(workflow.databaseRecord?.status, "failed");
    assert.equal(workflow.databaseRecord?.error, message);
    assert.equal(workflow.databaseRecord?.progress, progress);
  });
}

test("does not retry a GitHub failure when its failed-status update fails", async (t) => {
  const workflow = mockWorkflow(t, { githubFailure: "metadata", failStage: "failed" });

  await start();
  await flushInitialization();
  assert.deepEqual(workflow.githubCalls, ["metadata"]);
  assert.deepEqual(
    workflow.updates.map((payload) => payload.current_stage),
    ["failed"],
  );
  assert.equal(workflow.databaseRecord?.status, "initializing");
  assert.equal(workflow.databaseRecord?.error, null);
  assert.equal(workflow.diagnostics.length, 1);
});

test("concurrent initializations keep independent last acknowledged states", async (t) => {
  const alphaPaused = deferred<void>();
  const alphaPending = deferred<Response>();
  const ids = new Map<string, string>();
  const rows = new Map<string, Record<string, unknown>>();
  const attempts = new Map<string, Record<string, unknown>[]>();
  const diagnostics: unknown[][] = [];

  t.mock.method(console, "error", (...args: unknown[]) => {
    diagnostics.push(args);
  });

  mockFetch(t, async (url, init) => {
    if (url.hostname === "example.supabase.co") {
      assert.equal(url.pathname, "/rest/v1/repositories");
      const payload = JSON.parse(String(init?.body));

      if ("indexing_status" in payload && !("current_stage" in payload)) {
        return json([]);
      }

      if (init?.method === "POST") {
        const id = String(payload.repository_id);

        ids.set(String(payload.name), id);
        rows.set(id, payload);
        attempts.set(id, []);

        return json({ repository_id: id }, 201);
      }

      assert.equal(init?.method, "PATCH");
      const id = String(url.searchParams.get("repository_id")).slice(3);
      const name = String(rows.get(id)?.name);

      attempts.get(id)?.push(payload);
      if (name === "alpha" && payload.current_stage === "fetching_tree_sha") {
        alphaPaused.resolve();
        const response = await alphaPending.promise;

        if (response.ok) {
          rows.set(id, { ...rows.get(id), ...payload });
        }

        return response;
      }

      if (name === "alpha" && payload.current_stage === "fetching_file_tree") {
        return json({ code: "XX000", message: sensitiveMessage }, 500);
      }

      rows.set(id, { ...rows.get(id), ...payload });

      return json({ repository_id: id });
    }

    assert.equal(url.hostname, "api.github.com");
    const name = url.pathname.split("/")[3];

    if (url.pathname.includes("/commits/")) {
      return json({ commit: { tree: { sha: `${name}-sha` } } });
    }

    if (url.pathname.includes("/git/trees/")) {
      return json({ tree: [], truncated: false });
    }

    return json({
      ...metadata,
      name,
      full_name: `owner/${name}`,
      html_url: `https://github.com/owner/${name}`,
    });
  });

  const alpha = await createRepository({ repositoryUrl: "https://github.com/owner/alpha" });

  assert.ok(alpha.ok);
  await alphaPaused.promise;
  const beta = await createRepository({ repositoryUrl: "https://github.com/owner/beta" });

  assert.ok(beta.ok);
  await flushInitialization();
  assert.equal(rows.get(beta.data.repositoryId)?.status, "completed");
  assert.equal(rows.get(alpha.data.repositoryId)?.progress, 50);

  alphaPending.resolve(json({ repository_id: alpha.data.repositoryId }));
  await flushInitialization();
  assert.equal(ids.get("alpha"), alpha.data.repositoryId);
  assert.equal(ids.get("beta"), beta.data.repositoryId);
  assert.deepEqual(
    attempts.get(alpha.data.repositoryId)?.map((payload) => payload.current_stage),
    ["fetching_tree_sha", "fetching_file_tree", "failed"],
  );
  assert.deepEqual(
    attempts.get(beta.data.repositoryId)?.map((payload) => payload.progress),
    [70, 80, 90, 95, 100],
  );
  assert.deepEqual(rows.get(alpha.data.repositoryId), {
    repository_id: alpha.data.repositoryId,
    owner: "owner",
    name: "alpha",
    repository_url: "https://github.com/owner/alpha",
    created_at: rows.get(alpha.data.repositoryId)?.created_at,
    status: "failed",
    current_stage: "failed",
    progress: 70,
    repository_metadata: {
      name: "alpha",
      fullName: "owner/alpha",
      description: null,
      defaultBranch: "main",
      language: null,
      stargazersCount: 0,
      forksCount: 0,
      visibility: "public",
      htmlUrl: "https://github.com/owner/alpha",
    },
    tree_sha: null,
    tree_truncated: false,
    error: persistenceMessage,
    indexing_status: "pending",
    indexing_stage: "pending",
    indexing_progress: 0,
    indexing_error: null,
  });
  assert.equal(rows.get(beta.data.repositoryId)?.status, "completed");
  assert.equal(rows.get(beta.data.repositoryId)?.progress, 100);
  assert.equal(rows.get(beta.data.repositoryId)?.tree_sha, "beta-sha");
  assert.deepEqual(diagnostics, [
    [
      "Failed to persist repository initialization update.",
      {
        repositoryId: alpha.data.repositoryId,
        currentStage: "fetching_file_tree",
      },
    ],
  ]);
});

test("inserting empty repository files succeeds without a database request", async (t) => {
  const requests = mockRepositoryFiles(t, async () => emptyResponse());

  assert.equal(await insertRepositoryFiles("new-repository", []), true);
  assert.deepEqual(requests, []);
});

test("inserting a single repository files batch maps all fields and leaves generated columns out", async (t) => {
  const requests = mockRepositoryFiles(t, async () => emptyResponse());
  const entries: RepositoryTreeEntry[] = [
    { path: "src", type: "tree", sha: "tree-sha" },
    { path: "src/index.ts", type: "blob", sha: "file-sha", size: 0 },
    { path: "README.md", type: "blob", sha: "readme-sha", size: 42 },
  ];

  assert.equal(await insertRepositoryFiles("new-repository", entries), true);
  assert.deepEqual(requests, [
    {
      method: "POST",
      filter: null,
      select: null,
      body: [
        { repository_id: "new-repository", path: "src", type: "tree", sha: "tree-sha", size: null },
        {
          repository_id: "new-repository",
          path: "src/index.ts",
          type: "blob",
          sha: "file-sha",
          size: 0,
        },
        {
          repository_id: "new-repository",
          path: "README.md",
          type: "blob",
          sha: "readme-sha",
          size: 42,
        },
      ],
    },
  ]);
});

test("inserting multiple repository files batches waits for each batch and preserves order", async (t) => {
  const first = deferred<Response>();
  const second = deferred<Response>();
  const firstStarted = deferred<void>();
  const secondStarted = deferred<void>();
  const thirdStarted = deferred<void>();
  const requests = mockRepositoryFiles(t, async (_request, index) => {
    if (index === 0) {
      firstStarted.resolve();

      return first.promise;
    }

    if (index === 1) {
      secondStarted.resolve();

      return second.promise;
    }

    thirdStarted.resolve();

    return emptyResponse();
  });
  const entries = fileEntries(1001);
  const insertion = insertRepositoryFiles("new-repository", entries);

  await firstStarted.promise;
  assert.equal(requests.length, 1);
  assert.equal((requests[0].body as unknown[]).length, 500);

  first.resolve(emptyResponse());
  await secondStarted.promise;
  assert.equal(requests.length, 2);
  assert.equal((requests[1].body as unknown[]).length, 500);

  second.resolve(emptyResponse());
  await thirdStarted.promise;
  assert.equal(await insertion, true);
  assert.equal(requests.length, 3);
  assert.ok(requests.every((request) => request.method === "POST"));
  assert.deepEqual(
    requests.flatMap((request) => request.body as unknown[]),
    entries.map((entry) => ({
      repository_id: "new-repository",
      path: entry.path,
      type: entry.type,
      sha: entry.sha,
      size: entry.size,
    })),
  );
  assert.equal((requests[2].body as unknown[]).length, 1);
});

for (const failure of ["response", "exception"] as const) {
  test(`a repository files insertion ${failure} stops subsequent batches and cleans up only that repository`, async (t) => {
    const diagnostics: unknown[][] = [];

    t.mock.method(console, "error", (...args: unknown[]) => {
      diagnostics.push(args);
    });
    const requests = mockRepositoryFiles(t, async (request, index) => {
      if (request.method === "DELETE") {
        return emptyResponse(204);
      }

      if (index === 1) {
        if (failure === "exception") {
          throw new Error(sensitiveMessage);
        }

        return json({ code: "23505", message: sensitiveMessage }, 409);
      }

      return emptyResponse();
    });

    assert.equal(await insertRepositoryFiles("new-repository", fileEntries(1001)), false);
    assert.deepEqual(
      requests.map(({ method, filter, select }) => ({ method, filter, select })),
      [
        { method: "POST", filter: null, select: null },
        { method: "POST", filter: null, select: null },
        { method: "DELETE", filter: "eq.new-repository", select: null },
      ],
    );
    assert.equal(requests[2].body, undefined);
    assert.deepEqual(diagnostics, [
      [
        "Failed to insert repository files.",
        {
          repositoryId: "new-repository",
          batchStart: 500,
          code: failure === "response" ? "23505" : undefined,
        },
      ],
    ]);
    assert.ok(!JSON.stringify(diagnostics).includes(sensitiveMessage));
  });
}

for (const failure of ["response", "exception"] as const) {
  test(`a repository files cleanup ${failure} is logged separately and still returns false`, async (t) => {
    const diagnostics: unknown[][] = [];

    t.mock.method(console, "error", (...args: unknown[]) => {
      diagnostics.push(args);
    });
    const requests = mockRepositoryFiles(t, async (request) => {
      if (request.method === "DELETE") {
        if (failure === "exception") {
          throw new Error(sensitiveMessage);
        }

        return json({ code: "XX000", message: sensitiveMessage }, 500);
      }

      return json({ code: "23505", message: sensitiveMessage }, 409);
    });

    assert.equal(await insertRepositoryFiles("new-repository", fileEntries(501)), false);
    assert.deepEqual(
      requests.map(({ method, filter }) => ({ method, filter })),
      [
        { method: "POST", filter: null },
        { method: "DELETE", filter: "eq.new-repository" },
      ],
    );
    assert.deepEqual(diagnostics, [
      [
        "Failed to insert repository files.",
        { repositoryId: "new-repository", batchStart: 0, code: "23505" },
      ],
      [
        "Failed to clean up repository files.",
        {
          repositoryId: "new-repository",
          code: failure === "response" ? "XX000" : undefined,
        },
      ],
    ]);
    assert.ok(!JSON.stringify(diagnostics).includes(sensitiveMessage));
    assert.ok(!JSON.stringify(diagnostics).includes("synthetic-test-secret"));
  });
}

import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test } from "node:test";

import {
  chunkAndFormatRepositoryFile,
  createRepositoryFilesProcessor,
  DEFAULT_FILE_PROCESSING_CONCURRENCY,
  processRepositoryFiles,
  retrieveAndValidateRepositoryFile,
} from "../src/services/rag";

import type {
  FileProcessingDependencies,
  PrioritizedRepositoryFile,
  RepositoryFilesProcessingOptions,
  RepositoryFilesProcessingResult,
} from "../src/services/rag";

function file(
  path: string,
  size?: number,
  type: "blob" | "tree" = "blob",
): PrioritizedRepositoryFile {
  return {
    entry: { path, sha: path, type, ...(size === undefined ? {} : { size }) },
    score: 1,
    reasons: [path],
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });

  return { promise, resolve };
}

function fetchContents(contents: Record<string, string>): FileProcessingDependencies["fetchBytes"] {
  return async (_owner, _repository, sha) => ({
    ok: true,
    data: { bytes: Buffer.from(contents[sha]) },
  });
}

function simpleChunk(): FileProcessingDependencies["chunk"] {
  return async (content, filePath, language) => ({
    strategy: "text",
    chunks: [
      {
        filePath,
        language,
        content,
        chunkIndex: 0,
        startLine: 1,
        endLine: 1,
        sizeBytes: Buffer.byteLength(content),
      },
    ],
  });
}

test("exposes the default concurrency and handles empty inputs without network operations", async (t) => {
  assert.equal(DEFAULT_FILE_PROCESSING_CONCURRENCY, 5);
  const fetchBytes = t.mock.fn(fetchContents({}));
  const process = createRepositoryFilesProcessor({ fetchBytes });

  assert.deepEqual(await process("owner", "repo", []), {
    processedFiles: [],
    failedFiles: [],
    deferredFiles: [],
    totalProcessedBytes: 0,
  });
  assert.equal(fetchBytes.mock.callCount(), 0);
});

test("fetches and validates in bounded groups and starts the next group after the current group settles", async (t) => {
  const files = Array.from({ length: 5 }, (_, index) => file(`${index}.txt`));
  const starts = files.map(() => deferred<void>());
  const releases = files.map(() => deferred<void>());
  const started: string[] = [];
  let active = 0;
  let peak = 0;
  const fetchBytes = t.mock.fn(async (_owner: string, _repository: string, sha: string) => {
    const index = Number(sha.split(".")[0]);

    started.push(sha);
    active++;
    peak = Math.max(peak, active);
    starts[index].resolve();
    await releases[index].promise;
    active--;

    return { ok: true as const, data: { bytes: Buffer.from("x") } };
  });
  const process = createRepositoryFilesProcessor({ fetchBytes });
  const pending = process("owner", "repo", files, { concurrency: 2 });

  await Promise.all(starts.slice(0, 2).map((start) => start.promise));
  assert.deepEqual(started, ["0.txt", "1.txt"]);
  releases[1].resolve();
  await Promise.resolve();
  assert.deepEqual(started, ["0.txt", "1.txt"]);
  releases[0].resolve();
  await Promise.all(starts.slice(2, 4).map((start) => start.promise));
  assert.deepEqual(started, ["0.txt", "1.txt", "2.txt", "3.txt"]);
  releases[2].resolve();
  releases[3].resolve();
  await starts[4].promise;
  releases[4].resolve();
  const result = await pending;

  assert.deepEqual(
    result.processedFiles.map((entry) => entry.file),
    files,
  );
  assert.equal(result.totalProcessedBytes, 5);
  assert.equal(peak, 2);
  assert.equal(active, 0);
});

test("defaults to five concurrent fetches without exceeding the limit", async () => {
  const files = Array.from({ length: 7 }, (_, index) => file(`${index}.txt`));
  const starts = files.map(() => deferred<void>());
  const releases = files.map(() => deferred<void>());
  const started: string[] = [];
  const fetchBytes: FileProcessingDependencies["fetchBytes"] = async (_owner, _repository, sha) => {
    const index = Number(sha.split(".")[0]);

    started.push(sha);
    starts[index].resolve();
    await releases[index].promise;

    return { ok: true, data: { bytes: Buffer.from("x") } };
  };
  const process = createRepositoryFilesProcessor({ fetchBytes });
  const pending = process("owner", "repo", files);

  await Promise.all(starts.slice(0, 5).map((start) => start.promise));
  assert.equal(started.length, 5);
  for (const release of releases.slice(0, 5)) {
    release.resolve();
  }

  await Promise.all(starts.slice(5).map((start) => start.promise));
  assert.equal(started.length, 7);
  for (const release of releases.slice(5)) {
    release.resolve();
  }

  assert.equal((await pending).processedFiles.length, 7);
});

test("allocates actual validated bytes strictly in priority order despite out-of-order completion", async () => {
  const files = [file("a.txt", 1), file("b.txt", 100), file("c.txt", 100), file("d.txt", 100)];
  const releases = files.map(() => deferred<void>());
  const started = files.map(() => deferred<void>());
  const contents = ["aaaaaa", "bbbb", "ccc", "dd"];
  const fetchBytes: FileProcessingDependencies["fetchBytes"] = async (_owner, _repository, sha) => {
    const index = files.findIndex((entry) => entry.entry.sha === sha);

    started[index].resolve();
    await releases[index].promise;

    return { ok: true, data: { bytes: Buffer.from(contents[index]) } };
  };
  const chunks: string[] = [];
  const chunk: FileProcessingDependencies["chunk"] = async (content, path, language) => {
    chunks.push(path);

    return simpleChunk()(content, path, language, {
      targetChunkSizeBytes: 4,
      maxChunkSizeBytes: 8,
      overlapBytes: 0,
    });
  };
  const process = createRepositoryFilesProcessor({ fetchBytes, chunk });
  const pending = process("owner", "repo", files, { concurrency: 4, maxTotalSizeBytes: 8 });

  await Promise.all(started.map((start) => start.promise));
  releases[1].resolve();
  releases[2].resolve();
  releases[3].resolve();
  releases[0].resolve();
  const result = await pending;

  assert.deepEqual(
    result.processedFiles.map((entry) => entry.file),
    [files[0], files[3]],
  );
  assert.deepEqual(result.deferredFiles, [
    { file: files[1], reason: "total_size_limit" },
    { file: files[2], reason: "total_size_limit" },
  ]);
  assert.deepEqual(chunks, ["a.txt", "d.txt"]);
  assert.equal(result.totalProcessedBytes, 8);
  assert.equal(result.processedFiles[0].file, files[0]);
});

test("uses validated UTF-8 bytes, not GitHub metadata, and allows exact aggregate boundaries", async () => {
  const files = [file("a.txt", 999), file("b.txt", 1), file("c.txt", 0)];
  const process = createRepositoryFilesProcessor({
    fetchBytes: fetchContents({ "a.txt": "😀", "b.txt": "é", "c.txt": "x" }),
  });
  const result = await process("owner", "repo", files, { concurrency: 3, maxTotalSizeBytes: 5 });

  assert.deepEqual(
    result.processedFiles.map((entry) => entry.file),
    [files[0], files[2]],
  );
  assert.deepEqual(result.deferredFiles, [{ file: files[1], reason: "total_size_limit" }]);
  assert.deepEqual(
    result.processedFiles.map((entry) => entry.sizeBytes),
    [4, 1],
  );
  assert.equal(result.totalProcessedBytes, 5);

  const exact = await process("owner", "repo", files.slice(0, 2), { maxTotalSizeBytes: 6 });

  assert.deepEqual(
    exact.processedFiles.map((entry) => entry.file),
    files.slice(0, 2),
  );
  assert.equal(exact.totalProcessedBytes, 6);
});

test("isolates retrieval, validation and processing failures without charging their bytes", async () => {
  const files = [
    file("retrieval.txt", 100),
    file("invalid.txt", 100),
    file("processing.txt", 100),
    file("good.txt", 1),
    file("too-big.txt", 1),
    file("last.txt", 1),
  ];
  const fetchBytes: FileProcessingDependencies["fetchBytes"] = async (_owner, _repository, sha) => {
    if (sha === "retrieval.txt") {
      return { ok: false, statusCode: 404, message: "safe provider failure" };
    }

    return {
      ok: true,
      data: {
        bytes: Buffer.from(
          sha === "invalid.txt"
            ? "\0"
            : sha === "good.txt"
              ? "abc"
              : sha === "too-big.txt"
                ? "de"
                : "x",
        ),
      },
    };
  };
  const chunk: FileProcessingDependencies["chunk"] = async (content, path, language) => {
    if (path === "processing.txt") {
      throw new Error("sensitive source");
    }

    return simpleChunk()(content, path, language, {
      targetChunkSizeBytes: 4,
      maxChunkSizeBytes: 8,
      overlapBytes: 0,
    });
  };
  const process = createRepositoryFilesProcessor({ fetchBytes, chunk });
  const result = await process("owner", "repo", files, { maxTotalSizeBytes: 4, concurrency: 3 });

  assert.deepEqual(result.failedFiles, [
    {
      ok: false,
      file: files[0],
      stage: "retrieval",
      reason: "retrieval_failed",
      statusCode: 404,
      message: "safe provider failure",
    },
    { ok: false, file: files[1], stage: "validation", reason: "binary_content" },
    {
      ok: false,
      file: files[2],
      stage: "processing",
      reason: "unexpected_error",
      message: "Unable to process repository file.",
    },
  ]);
  assert.deepEqual(
    result.processedFiles.map((entry) => entry.file),
    [files[3], files[5]],
  );
  assert.deepEqual(result.deferredFiles, [{ file: files[4], reason: "total_size_limit" }]);
  assert.equal(result.totalProcessedBytes, 4);
});

test("preserves non-blob failures and does not fetch or chunk deferred files", async (t) => {
  const files = [file("folder", 1, "tree"), file("large.txt"), file("small.txt")];
  const fetchBytes = t.mock.fn(fetchContents({ "large.txt": "abcdef", "small.txt": "x" }));
  const chunk = t.mock.fn(simpleChunk());
  const process = createRepositoryFilesProcessor({ fetchBytes, chunk });
  const result = await process("owner", "repo", files, {
    maxFileSizeBytes: 10,
    maxTotalSizeBytes: 1,
  });

  assert.deepEqual(result.failedFiles, [
    { ok: false, file: files[0], stage: "validation", reason: "not_a_file" },
  ]);
  assert.deepEqual(result.deferredFiles, [{ file: files[1], reason: "total_size_limit" }]);
  assert.deepEqual(
    result.processedFiles.map((entry) => entry.file),
    [files[2]],
  );
  assert.deepEqual(
    fetchBytes.mock.calls.map((call) => call.arguments[2]),
    ["large.txt", "small.txt"],
  );
  assert.deepEqual(
    chunk.mock.calls.map((call) => call.arguments[1]),
    ["small.txt"],
  );
});

test("preserves individual file validation failures and continues after them", async () => {
  const files = [file("large.txt"), file("empty.txt"), file("good.txt")];
  const process = createRepositoryFilesProcessor({
    fetchBytes: fetchContents({ "large.txt": "abcde", "empty.txt": "", "good.txt": "a" }),
  });
  const result = await process("owner", "repo", files, { maxFileSizeBytes: 3 });

  assert.deepEqual(result.failedFiles, [
    { ok: false, file: files[0], stage: "validation", reason: "file_size_limit" },
    { ok: false, file: files[1], stage: "validation", reason: "empty_content" },
  ]);
  assert.deepEqual(
    result.processedFiles.map((entry) => entry.file),
    [files[2]],
  );
  assert.equal(result.totalProcessedBytes, 1);
});

test("validates configuration before networking, including empty input and chunking configuration", async (t) => {
  const fetchBytes = t.mock.fn(fetchContents({}));
  const process = createRepositoryFilesProcessor({ fetchBytes });

  for (const field of ["maxFileSizeBytes", "maxTotalSizeBytes"] as const) {
    for (const value of [-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, "2", null]) {
      await assert.rejects(
        Reflect.apply(process, undefined, ["owner", "repo", [], { [field]: value }]),
        TypeError,
      );
    }
  }

  for (const value of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, "2", null]) {
    await assert.rejects(
      Reflect.apply(process, undefined, ["owner", "repo", [file("x.txt")], { concurrency: value }]),
      TypeError,
    );
  }

  await assert.rejects(
    process("owner", "repo", [], {
      chunkingConfig: { targetChunkSizeBytes: 1, maxChunkSizeBytes: 1, overlapBytes: 0 },
    }),
    Error,
  );
  await assert.rejects(process("owner", "repo", [], { language: "" }), TypeError);
  await assert.rejects(Reflect.apply(process, undefined, ["owner", "repo", [], null]), TypeError);
  assert.equal(fetchBytes.mock.callCount(), 0);
  const options: RepositoryFilesProcessingOptions = {
    maxTotalSizeBytes: 0,
    maxFileSizeBytes: 0,
    concurrency: Number.MAX_SAFE_INTEGER,
  };
  const result: RepositoryFilesProcessingResult = await process("owner", "repo", [], options);

  assert.deepEqual(result, {
    processedFiles: [],
    failedFiles: [],
    deferredFiles: [],
    totalProcessedBytes: 0,
  });
});

test("keeps the single-file stages reusable and the default multi-file service on mocked GitHub", async (t) => {
  const files = [file("a.txt"), file("b.txt")];
  const fetch = t.mock.method(global, "fetch", async (url: string | URL | Request) => {
    const sha = String(url).split("/").at(-1);

    return Response.json({
      content: Buffer.from(sha === "a.txt" ? "first" : "second").toString("base64"),
      encoding: "base64",
    });
  });
  const validated = await retrieveAndValidateRepositoryFile("owner", "repo", files[0]);

  assert.equal(validated.ok, true);
  if (!validated.ok) {
    return;
  }

  const processed = await chunkAndFormatRepositoryFile(validated);

  assert.equal(processed.ok, true);
  if (!processed.ok) {
    return;
  }

  assert.equal(processed.chunks[0].content, "first");
  const result = await processRepositoryFiles("owner", "repo", files);

  assert.deepEqual(
    result.processedFiles.map((entry) => entry.file),
    files,
  );
  assert.equal(result.totalProcessedBytes, 11);
  assert.equal(fetch.mock.callCount(), 3);
});

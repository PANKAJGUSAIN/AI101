import assert from "node:assert/strict";
import { test } from "node:test";

import { DEFAULT_INDEXING_BUDGET, selectFilesForIndexing } from "../src/services/rag";

import type { IndexingBudget, PrioritizedRepositoryFile } from "../src/services/rag";

function budget(overrides: Partial<IndexingBudget> = {}): IndexingBudget {
  return { maxFiles: 10, maxFileSizeBytes: 100, maxTotalSizeBytes: 100, ...overrides };
}

function file(path: string, size?: unknown, score = 0): PrioritizedRepositoryFile {
  const entry = { path, type: "blob" as const, sha: `sha:${path}` };

  if (size !== undefined) {
    Object.defineProperty(entry, "size", { value: size, enumerable: true });
  }

  return { entry, score, reasons: [`reason:${path}`] };
}

test("exposes configurable starting budget values and handles empty input", () => {
  assert.deepEqual(DEFAULT_INDEXING_BUDGET, {
    maxFiles: 50,
    maxFileSizeBytes: 100 * 1024,
    maxTotalSizeBytes: 500 * 1024,
  });
  assert.deepEqual(selectFilesForIndexing([], DEFAULT_INDEXING_BUDGET), {
    selectedFiles: [],
    deferredFiles: [],
    totalSelectedBytes: 0,
  });
});

test("selects all fitting files and reports accurate total bytes", () => {
  const files = [file("a", 10), file("b", 20), file("c", 30)];
  const result = selectFilesForIndexing(files, budget());

  assert.deepEqual(result, { selectedFiles: files, deferredFiles: [], totalSelectedBytes: 60 });
  assert.equal(result.selectedFiles[0], files[0]);
});

test("enforces maximum file count without counting deferred files", () => {
  const files = [
    file("unknown"),
    file("large", 101),
    file("first", 20),
    file("second", 30),
    file("third", 1),
  ];
  const result = selectFilesForIndexing(files, budget({ maxFiles: 2 }));

  assert.deepEqual(result, {
    selectedFiles: [files[2], files[3]],
    deferredFiles: [
      { file: files[0], reason: "unknown_size" },
      { file: files[1], reason: "file_size_limit" },
      { file: files[4], reason: "file_count_limit" },
    ],
    totalSelectedBytes: 50,
  });
});

test("enforces individual and cumulative budgets and continues to subsequent smaller files", () => {
  const files = [
    file("too-large", 11),
    file("first", 8),
    file("does-not-fit", 6),
    file("exact", 4),
    file("zero", 0),
    file("over-total", 1),
  ];
  const result = selectFilesForIndexing(
    files,
    budget({ maxFiles: 5, maxFileSizeBytes: 10, maxTotalSizeBytes: 12 }),
  );

  assert.deepEqual(result, {
    selectedFiles: [files[1], files[3], files[4]],
    deferredFiles: [
      { file: files[0], reason: "file_size_limit" },
      { file: files[2], reason: "total_size_limit" },
      { file: files[5], reason: "total_size_limit" },
    ],
    totalSelectedBytes: 12,
  });
});

test("defers missing and invalid file sizes as unknown", () => {
  const files = [
    file("missing"),
    file("null", null),
    file("string", "10"),
    file("negative", -1),
    file("fraction", 1.5),
    file("nan", NaN),
    file("infinity", Infinity),
    file("unsafe", Number.MAX_SAFE_INTEGER + 1),
    file("valid", 1),
  ];
  const result = selectFilesForIndexing(files, budget());

  assert.deepEqual(result.selectedFiles, [files[8]]);
  assert.deepEqual(
    result.deferredFiles,
    files.slice(0, 8).map((file) => ({ file, reason: "unknown_size" })),
  );
  assert.equal(result.totalSelectedBytes, 1);
});

test("selects zero-byte files and exact individual and cumulative boundaries", () => {
  const files = [file("zero", 0), file("individual", 10), file("exact", 10), file("over", 1)];
  const result = selectFilesForIndexing(
    files,
    budget({ maxFiles: 4, maxFileSizeBytes: 10, maxTotalSizeBytes: 20 }),
  );

  assert.deepEqual(result, {
    selectedFiles: files.slice(0, 3),
    deferredFiles: [{ file: files[3], reason: "total_size_limit" }],
    totalSelectedBytes: 20,
  });
});

test("handles zero-valued budgets and deferral precedence", () => {
  const files = [file("unknown"), file("zero", 0), file("positive", 1)];

  assert.deepEqual(
    selectFilesForIndexing(
      files,
      budget({ maxFiles: 0, maxFileSizeBytes: 0, maxTotalSizeBytes: 0 }),
    ),
    {
      selectedFiles: [],
      deferredFiles: files.map((file) => ({ file, reason: "file_count_limit" })),
      totalSelectedBytes: 0,
    },
  );
  assert.deepEqual(
    selectFilesForIndexing(
      files,
      budget({ maxFiles: 3, maxFileSizeBytes: 0, maxTotalSizeBytes: 0 }),
    ),
    {
      selectedFiles: [files[1]],
      deferredFiles: [
        { file: files[0], reason: "unknown_size" },
        { file: files[2], reason: "file_size_limit" },
      ],
      totalSelectedBytes: 0,
    },
  );
  assert.deepEqual(
    selectFilesForIndexing(
      files,
      budget({ maxFiles: 3, maxFileSizeBytes: 5, maxTotalSizeBytes: 0 }),
    ),
    {
      selectedFiles: [files[1]],
      deferredFiles: [
        { file: files[0], reason: "unknown_size" },
        { file: files[2], reason: "total_size_limit" },
      ],
      totalSelectedBytes: 0,
    },
  );
});

test("checks file count before size, individual limit before total, and total before selection", () => {
  const files = [
    file("unknown"),
    file("oversized", 6),
    file("fits-file-only", 4),
    file("exact", 3),
    file("unknown-after-count"),
    file("oversized-after-count", 8),
  ];
  const result = selectFilesForIndexing(
    files,
    budget({ maxFiles: 1, maxFileSizeBytes: 5, maxTotalSizeBytes: 3 }),
  );

  assert.deepEqual(result, {
    selectedFiles: [files[3]],
    deferredFiles: [
      { file: files[0], reason: "unknown_size" },
      { file: files[1], reason: "file_size_limit" },
      { file: files[2], reason: "total_size_limit" },
      { file: files[4], reason: "file_count_limit" },
      { file: files[5], reason: "file_count_limit" },
    ],
    totalSelectedBytes: 3,
  });
});

test("accepts safe integer budget boundaries without overflowing totals", () => {
  const files = [file("maximum", Number.MAX_SAFE_INTEGER), file("zero", 0), file("positive", 1)];
  const result = selectFilesForIndexing(
    files,
    budget({
      maxFiles: Number.MAX_SAFE_INTEGER,
      maxFileSizeBytes: Number.MAX_SAFE_INTEGER,
      maxTotalSizeBytes: Number.MAX_SAFE_INTEGER,
    }),
  );

  assert.deepEqual(result, {
    selectedFiles: [files[0], files[1]],
    deferredFiles: [{ file: files[2], reason: "total_size_limit" }],
    totalSelectedBytes: Number.MAX_SAFE_INTEGER,
  });
});

test("rejects invalid budget fields with descriptive errors even for empty input", () => {
  for (const field of ["maxFiles", "maxFileSizeBytes", "maxTotalSizeBytes"] as const) {
    for (const invalid of [
      -1,
      1.5,
      NaN,
      Infinity,
      Number.MAX_SAFE_INTEGER + 1,
      "1",
      null,
      undefined,
    ]) {
      const invalidBudget = budget();

      Object.defineProperty(invalidBudget, field, { value: invalid, enumerable: true });
      assert.throws(
        () => selectFilesForIndexing([], invalidBudget),
        (error: unknown) => {
          assert.ok(error instanceof Error);
          assert.ok(error.message.includes(field));
          assert.ok(error.message.includes("safe integer"));

          return true;
        },
      );
    }
  }

  assert.throws(
    () => Reflect.apply(selectFilesForIndexing, undefined, [[], null]),
    /Indexing budget must be an object/,
  );
});

test("preserves priority order, entry metadata and references without mutating input", () => {
  const files = [
    file("third", 1, 3),
    file("unknown", undefined, 100),
    file("first", 1, 1),
    file("fourth", 1, 99),
  ];
  const original = files.map((item) => ({
    ...item,
    entry: { ...item.entry },
    reasons: [...item.reasons],
  }));

  for (const item of files) {
    Object.freeze(item.entry);
    Object.freeze(item.reasons);
    Object.freeze(item);
  }

  Object.freeze(files);
  const limits = budget({ maxFiles: 2 });

  Object.freeze(limits);

  const result = selectFilesForIndexing(files, limits);

  assert.deepEqual(files, original);
  assert.deepEqual(result.selectedFiles, [files[0], files[2]]);
  assert.deepEqual(result.deferredFiles, [
    { file: files[1], reason: "unknown_size" },
    { file: files[3], reason: "file_count_limit" },
  ]);
  assert.equal(result.selectedFiles[0], files[0]);
  assert.equal(result.deferredFiles[0].file, files[1]);
  assert.deepEqual(selectFilesForIndexing(files, limits), result);
  assert.equal(result.totalSelectedBytes, 2);
});

test("places every input exactly once in selected or deferred results in original order", () => {
  const files = [file("a", 2), file("b"), file("c", 3), file("d", 8), file("e", 0), file("f", 4)];
  const result = selectFilesForIndexing(
    files,
    budget({ maxFiles: 3, maxFileSizeBytes: 5, maxTotalSizeBytes: 5 }),
  );
  const all = [...result.selectedFiles, ...result.deferredFiles.map(({ file }) => file)];

  assert.equal(all.length, files.length);
  for (const item of files) {
    assert.equal(all.filter((output) => output === item).length, 1);
  }

  assert.deepEqual(result.selectedFiles, [files[0], files[2], files[4]]);
  assert.deepEqual(result.deferredFiles, [
    { file: files[1], reason: "unknown_size" },
    { file: files[3], reason: "file_size_limit" },
    { file: files[5], reason: "file_count_limit" },
  ]);
});

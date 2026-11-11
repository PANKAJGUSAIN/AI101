import assert from "node:assert/strict";
import { test } from "node:test";

import {
  DEFAULT_INDEXING_BUDGET,
  filterRepositoryFiles,
  prepareRepositoryFiles,
  prioritizeRepositoryFiles,
  selectFilesForIndexing,
} from "../src/services/rag";

import type { RepositoryTreeEntry } from "../src/services/github";
import type { FilePreparationResult, IndexingBudget } from "../src/services/rag";

function entry(
  path: string,
  size?: number,
  type: RepositoryTreeEntry["type"] = "blob",
): RepositoryTreeEntry {
  return { path, type, sha: `sha:${path}`, ...(size === undefined ? {} : { size }) };
}

function budget(overrides: Partial<IndexingBudget> = {}): IndexingBudget {
  return { maxFiles: 10, maxFileSizeBytes: 100, maxTotalSizeBytes: 100, ...overrides };
}

test("handles empty repositories with default and custom budgets", () => {
  const expected = {
    selectedFiles: [],
    excludedFiles: [],
    deferredFiles: [],
    totalSelectedBytes: 0,
  };

  assert.deepEqual(prepareRepositoryFiles([]), expected);
  assert.deepEqual(prepareRepositoryFiles([], budget({ maxFiles: 0 })), expected);
});

test("returns excluded files and their existing reasons without prioritizing them", () => {
  const entries = [
    entry("src", 1, "tree"),
    entry("src/.env", 1),
    entry("node_modules/lib/index.js", 1),
    entry("assets/logo.png", 1),
  ];
  const result = prepareRepositoryFiles(entries);

  assert.deepEqual(result, {
    selectedFiles: [],
    deferredFiles: [],
    totalSelectedBytes: 0,
    excludedFiles: [
      { entry: entries[0], reason: "not_a_file" },
      { entry: entries[1], reason: "excluded_filename" },
      { entry: entries[2], reason: "excluded_directory" },
      { entry: entries[3], reason: "unsupported_extension" },
    ],
  });
});

test("prioritizes eligible files and preserves their scores and reasons", () => {
  const entries = [
    entry("styles.css", 1),
    entry("src/services/auth.ts", 1),
    entry("README.md", 1),
    entry("src/index.ts", 1),
  ];
  const result = prepareRepositoryFiles(entries);

  assert.deepEqual(
    result.selectedFiles.map(({ entry, score, reasons }) => [entry.path, score, reasons]),
    [
      ["src/index.ts", 45, ["application_entry_point", "source_code"]],
      ["src/services/auth.ts", 35, ["source_code", "architectural_directory"]],
      ["README.md", 30, ["project_documentation"]],
      ["styles.css", -15, ["stylesheet_penalty"]],
    ],
  );
  assert.equal(result.totalSelectedBytes, 4);
  assert.deepEqual(result.excludedFiles, []);
  assert.deepEqual(result.deferredFiles, []);
});

test("enforces custom budget limits and deferral precedence without losing eligible files", () => {
  const entries = [
    entry("README.md", 20),
    entry("src/index.ts", 15),
    entry("src/services/auth.ts", 8),
    entry("src/unknown.ts"),
    entry("styles.css", 0),
  ];
  const result = prepareRepositoryFiles(
    entries,
    budget({ maxFiles: 2, maxFileSizeBytes: 15, maxTotalSizeBytes: 20 }),
  );

  assert.deepEqual(
    result.selectedFiles.map(({ entry }) => entry.path),
    ["src/index.ts", "styles.css"],
  );
  assert.deepEqual(
    result.deferredFiles.map(({ file, reason }) => [file.entry.path, reason]),
    [
      ["src/services/auth.ts", "total_size_limit"],
      ["README.md", "file_size_limit"],
      ["src/unknown.ts", "unknown_size"],
    ],
  );
  assert.equal(result.totalSelectedBytes, 15);
});

test("uses default indexing budget when omitted and permits explicit zero budgets", () => {
  const entries = [entry("src/a.ts", 100 * 1024), entry("src/b.ts", 100 * 1024 + 1)];
  const result = prepareRepositoryFiles(entries);

  assert.deepEqual(result, prepareRepositoryFiles(entries, DEFAULT_INDEXING_BUDGET));
  assert.deepEqual(
    result.selectedFiles.map(({ entry }) => entry.path),
    ["src/a.ts"],
  );
  assert.deepEqual(
    result.deferredFiles.map(({ reason }) => reason),
    ["file_size_limit"],
  );
  const zero = prepareRepositoryFiles(entries, budget({ maxFiles: 0 }));

  assert.deepEqual(zero.selectedFiles, []);
  assert.deepEqual(
    zero.deferredFiles.map(({ reason }) => reason),
    ["file_count_limit", "file_count_limit"],
  );
  assert.equal(zero.totalSelectedBytes, 0);
});

test("combines exclusion, prioritization and deferral without mutating frozen input", () => {
  const entries = [
    entry("src/services/auth.ts", 8),
    entry("assets/logo.png", 1),
    entry("README.md", 3),
    entry("styles.css"),
    entry("src/index.ts", 2),
  ];
  const original = entries.map((item) => ({ ...item }));

  for (const item of entries) {
    Object.freeze(item);
  }

  Object.freeze(entries);
  const limits = Object.freeze(
    budget({ maxFiles: 2, maxFileSizeBytes: 10, maxTotalSizeBytes: 10 }),
  );
  const result: FilePreparationResult = prepareRepositoryFiles(entries, limits);

  assert.deepEqual(entries, original);
  assert.deepEqual(result.excludedFiles, [{ entry: entries[1], reason: "unsupported_extension" }]);
  assert.deepEqual(
    result.selectedFiles.map(({ entry }) => entry.path),
    ["src/index.ts", "src/services/auth.ts"],
  );
  assert.deepEqual(
    result.deferredFiles.map(({ file, reason }) => [file.entry.path, reason]),
    [
      ["README.md", "file_count_limit"],
      ["styles.css", "file_count_limit"],
    ],
  );
  assert.equal(result.totalSelectedBytes, 10);
  assert.equal(result.excludedFiles[0].entry, entries[1]);
  assert.equal(result.selectedFiles[0].entry, entries[4]);
  assert.deepEqual(prepareRepositoryFiles(entries, limits), result);
});

test("composes the existing stages and propagates invalid budget validation", () => {
  const entries = [
    entry("src/services/auth.ts", 8),
    entry("package-lock.json", 1),
    entry("README.md", 3),
  ];
  const limits = budget({ maxFiles: 1 });
  const filtered = filterRepositoryFiles(entries);
  const prioritized = prioritizeRepositoryFiles(filtered.eligibleFiles);
  const selection = selectFilesForIndexing(prioritized, limits);

  assert.deepEqual(prepareRepositoryFiles(entries, limits), {
    ...selection,
    excludedFiles: filtered.excludedFiles,
  });
  assert.throws(() => prepareRepositoryFiles([], budget({ maxFiles: -1 })), /maxFiles/);
});

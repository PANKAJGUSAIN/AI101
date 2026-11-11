import assert from "node:assert/strict";
import { test } from "node:test";

import { filterRepositoryFiles } from "../src/services/rag";

import type { RepositoryTreeEntry } from "../src/services/github";
import type {
  ExcludedRepositoryFile,
  FileExclusionReason,
  FileFilteringResult,
} from "../src/services/rag";

function entry(
  path: string,
  type: RepositoryTreeEntry["type"] = "blob",
  size?: number,
): RepositoryTreeEntry {
  return { path, type, sha: `sha:${path}`, ...(size === undefined ? {} : { size }) };
}

function exclusions(result: FileFilteringResult): [string, FileExclusionReason][] {
  return result.excludedFiles.map(({ entry, reason }: ExcludedRepositoryFile) => [
    entry.path,
    reason,
  ]);
}

test("accepts supported programming languages, web files, documentation and configuration", () => {
  const paths = [
    "src/index.js",
    "src/view.jsx",
    "src/index.ts",
    "src/view.tsx",
    "src/module.mjs",
    "src/module.cjs",
    "src/main.py",
    "src/Main.java",
    "src/main.go",
    "src/main.rs",
    "src/main.rb",
    "src/main.php",
    "src/Main.cs",
    "src/main.cpp",
    "src/main.c",
    "src/main.h",
    "src/Main.kt",
    "src/Main.swift",
    "web/index.html",
    "web/main.css",
    "web/main.scss",
    "web/App.vue",
    "web/App.svelte",
    "docs/guide.md",
    "docs/guide.mdx",
    "docs/guide.rst",
    "docs/notes.txt",
    "config/settings.json",
    "config/settings.yaml",
    "config/settings.yml",
    "config/settings.toml",
    "config/settings.xml",
    "database/schema.sql",
    "api/schema.graphql",
    "api/service.proto",
  ];
  const entries = paths.map((path) => entry(path));
  const result = filterRepositoryFiles(entries);

  assert.deepEqual(result.eligibleFiles, entries);
  assert.deepEqual(result.excludedFiles, []);
});

test("accepts explicitly allowed extensionless filenames at any depth", () => {
  const paths = [
    "Dockerfile",
    "src/Makefile",
    "docs/README",
    "LICENSE",
    "ci/Jenkinsfile",
    "ruby/Gemfile",
    "deploy/Procfile",
  ];
  const entries = paths.map((path) => entry(path));

  assert.deepEqual(filterRepositoryFiles(entries), { eligibleFiles: entries, excludedFiles: [] });
});

test("includes test files and does not filter eligible files by size", () => {
  const entries = [
    entry("src/AuthService.test.ts"),
    entry("test/AuthService.spec.tsx"),
    entry("tests/test_auth.py"),
    entry("src/large.ts", "blob", Number.MAX_SAFE_INTEGER),
  ];

  assert.deepEqual(filterRepositoryFiles(entries), { eligibleFiles: entries, excludedFiles: [] });
});

test("rejects non-blob entries before checking their paths", () => {
  const entries = [
    entry("node_modules/.env", "tree"),
    entry("src", "tree"),
    entry("docs/README.md", "tree"),
    entry("src/index.ts"),
  ];
  const result = filterRepositoryFiles(entries);

  assert.deepEqual(result.eligibleFiles, [entries[3]]);
  assert.deepEqual(exclusions(result), [
    ["node_modules/.env", "not_a_file"],
    ["src", "not_a_file"],
    ["docs/README.md", "not_a_file"],
  ]);
});

test("rejects nested excluded directories using exact case-insensitive segments", () => {
  const excluded = [
    "node_modules/package/index.js",
    ".git/config",
    "src/dist/index.js",
    "src/build/main.ts",
    "tests/coverage/report.json",
    "web/.next/index.js",
    "web/.nuxt/index.js",
    "src/__pycache__/main.py",
    "src/.venv/main.py",
    "src/venv/main.py",
    "src/.cache/index.ts",
    "src/NODE_MODULES/pkg/index.js",
  ];
  const eligible = [
    "src/build-utils/index.ts",
    "src/distribution/index.ts",
    "src/coverage-report/index.ts",
    "src/my_node_modules/index.js",
    "src/.github/workflows/build.yml",
    "src/.venv-helper/index.py",
    "src/cache/index.ts",
    "src/build.txt",
  ];
  const entries = [...excluded, ...eligible].map((path) => entry(path));
  const result = filterRepositoryFiles(entries);

  assert.deepEqual(result.eligibleFiles, entries.slice(excluded.length));
  assert.deepEqual(
    exclusions(result),
    excluded.map((path) => [path, "excluded_directory"]),
  );
});

test("rejects lockfiles and other explicitly excluded filenames before extensions", () => {
  const paths = [
    "package-lock.json",
    "src/yarn.lock",
    "pnpm-lock.yaml",
    "bun.lock",
    "poetry.lock",
    "Cargo.lock",
    ".env",
    ".npmrc",
    ".pypirc",
    "nested/PACKAGE-LOCK.JSON",
  ];
  const result = filterRepositoryFiles(paths.map((path) => entry(path)));

  assert.deepEqual(result.eligibleFiles, []);
  assert.deepEqual(
    exclusions(result),
    paths.map((path) => [path, "excluded_filename"]),
  );
});

test("rejects sensitive filename patterns, minified files and source maps", () => {
  const paths = [
    ".env.local",
    "src/.ENV.PRODUCTION",
    "src/.env.",
    "app.min.js",
    "styles.MIN.CSS",
    "scripts/index.js.map",
    "scripts/index.MAP",
    "certs/server.pem",
    "certs/SERVER.KEY",
    "certs/archive.p12",
    "certs/archive.PFX",
  ];
  const result = filterRepositoryFiles(paths.map((path) => entry(path)));

  assert.deepEqual(result.eligibleFiles, []);
  assert.deepEqual(
    exclusions(result),
    paths.map((path) => [path, "excluded_pattern"]),
  );
});

test("rejects unsupported extensions and binary files without inspecting their contents", () => {
  const paths = [
    "assets/logo.png",
    "assets/logo.jpg",
    "assets/archive.zip",
    "bin/program.exe",
    "src/module.wasm",
    "docs/document.pdf",
    "src/index.ts.bak",
    "src/no-extension",
    "src/.gitignore",
    "src/.ts",
  ];
  const result = filterRepositoryFiles(paths.map((path) => entry(path)));

  assert.deepEqual(result.eligibleFiles, []);
  assert.deepEqual(
    exclusions(result),
    paths.map((path) => [path, "unsupported_extension"]),
  );
});

test("matches filenames, extensions and patterns case-insensitively", () => {
  const eligible = [
    "DOCKERFILE",
    "src/mAkEfIlE",
    "docs/rEaDmE",
    "LICENSE",
    "JENKINSFILE",
    "GEMFILE",
    "PROCFILE",
    "src/INDEX.TS",
    "docs/README.MD",
    "config/SETTINGS.YAML",
  ];
  const excluded = ["CARGO.LOCK", "src/.ENV.LOCAL", "src/APP.MIN.JS", "certs/SERVER.PEM"];
  const entries = [...eligible, ...excluded].map((path) => entry(path));
  const result = filterRepositoryFiles(entries);

  assert.deepEqual(result.eligibleFiles, entries.slice(0, eligible.length));
  assert.deepEqual(exclusions(result), [
    ["CARGO.LOCK", "excluded_filename"],
    ["src/.ENV.LOCAL", "excluded_pattern"],
    ["src/APP.MIN.JS", "excluded_pattern"],
    ["certs/SERVER.PEM", "excluded_pattern"],
  ]);
});

test("applies blocklists before allowlists and reports the first matching reason", () => {
  const entries = [
    entry("dist/Dockerfile"),
    entry("node_modules/package-lock.json"),
    entry(".env"),
    entry("src/.env.json"),
    entry("README.min.js"),
    entry("src/README"),
  ];
  const result = filterRepositoryFiles(entries);

  assert.deepEqual(result.eligibleFiles, [entries[5]]);
  assert.deepEqual(exclusions(result), [
    ["dist/Dockerfile", "excluded_directory"],
    ["node_modules/package-lock.json", "excluded_directory"],
    [".env", "excluded_filename"],
    ["src/.env.json", "excluded_pattern"],
    ["README.min.js", "excluded_pattern"],
  ]);
});

test("handles empty input without sharing mutable result arrays", () => {
  const first = filterRepositoryFiles([]);
  const second = filterRepositoryFiles([]);

  assert.deepEqual(first, { eligibleFiles: [], excludedFiles: [] });
  assert.notEqual(first.eligibleFiles, second.eligibleFiles);
  assert.notEqual(first.excludedFiles, second.excludedFiles);
});

test("preserves paths, metadata, references and input order without mutating input", () => {
  const entries = [
    entry("src/a.ts", "blob", 1),
    entry("node_modules/a.ts"),
    entry("docs/README"),
    entry("binary.exe", "blob", 2),
    entry("src/b.ts", "blob", 3),
    entry("src/tree", "tree"),
  ];
  const original = entries.map((item) => ({ ...item }));

  for (const item of entries) {
    Object.freeze(item);
  }

  Object.freeze(entries);

  const result = filterRepositoryFiles(entries);

  assert.deepEqual(entries, original);
  assert.deepEqual(result.eligibleFiles, [entries[0], entries[2], entries[4]]);
  assert.deepEqual(exclusions(result), [
    ["node_modules/a.ts", "excluded_directory"],
    ["binary.exe", "unsupported_extension"],
    ["src/tree", "not_a_file"],
  ]);
  assert.equal(result.eligibleFiles[0], entries[0]);
  assert.equal(result.excludedFiles[0].entry, entries[1]);
  assert.deepEqual(filterRepositoryFiles(entries), result);
});

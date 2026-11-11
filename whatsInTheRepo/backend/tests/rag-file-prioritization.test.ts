import assert from "node:assert/strict";
import { test } from "node:test";

import { filterRepositoryFiles, prioritizeRepositoryFiles } from "../src/services/rag";

import type { RepositoryTreeEntry } from "../src/services/github";
import type { PrioritizedRepositoryFile } from "../src/services/rag";

function entry(
  path: string,
  size?: number,
  type: RepositoryTreeEntry["type"] = "blob",
): RepositoryTreeEntry {
  return { path, type, sha: `sha:${path}`, ...(size === undefined ? {} : { size }) };
}

function scores(paths: string[]): Map<string, PrioritizedRepositoryFile> {
  return new Map(
    prioritizeRepositoryFiles(paths.map((path) => entry(path))).map((file) => [
      file.entry.path,
      file,
    ]),
  );
}

test("scores project documentation once, including README files and docs directories", () => {
  const result = scores([
    "README.md",
    "README",
    "docs/README.MD",
    "docs/guide.txt",
    "docs/setup.md",
    "docs/guide.mdx",
    "docs/guide.rst",
    "src/readme-guide.md",
    "other/guide.md",
  ]);

  for (const path of [
    "README.md",
    "README",
    "docs/README.MD",
    "docs/guide.txt",
    "docs/setup.md",
    "docs/guide.mdx",
    "docs/guide.rst",
    "src/readme-guide.md",
  ]) {
    assert.equal(result.get(path)?.score, 30);
    assert.deepEqual(result.get(path)?.reasons, ["project_documentation"]);
  }

  assert.equal(result.get("other/guide.md")?.score, 0);
});

test("only documentation extensions receive the docs directory bonus", () => {
  const result = scores([
    "docs/example.ts",
    "docs/styles.css",
    "docs/package.json",
    "src/services/auth.ts",
    "DOCS/GUIDE.MDX",
    "DOCS/EXAMPLE.TS",
    "DOCS/PACKAGE.JSON",
    "DOCS/STYLE.CSS",
    "docs/nested/example.py",
    "docs-old/guide.md",
  ]);

  for (const path of ["docs/example.ts", "DOCS/EXAMPLE.TS", "docs/nested/example.py"]) {
    assert.equal(result.get(path)?.score, 20);
    assert.deepEqual(result.get(path)?.reasons, ["source_code"]);
  }

  for (const path of ["docs/styles.css", "DOCS/STYLE.CSS"]) {
    assert.equal(result.get(path)?.score, -15);
    assert.deepEqual(result.get(path)?.reasons, ["stylesheet_penalty"]);
  }

  for (const path of ["docs/package.json", "DOCS/PACKAGE.JSON"]) {
    assert.equal(result.get(path)?.score, 30);
    assert.deepEqual(result.get(path)?.reasons, ["dependency_manifest"]);
  }

  assert.equal(result.get("DOCS/GUIDE.MDX")?.score, 30);
  assert.deepEqual(result.get("DOCS/GUIDE.MDX")?.reasons, ["project_documentation"]);
  assert.equal(result.get("src/services/auth.ts")?.score, 35);
  assert.deepEqual(result.get("src/services/auth.ts")?.reasons, [
    "source_code",
    "architectural_directory",
  ]);
  assert.equal(result.get("docs-old/guide.md")?.score, 0);
  assert.deepEqual(result.get("docs-old/guide.md")?.reasons, []);
});

test("scores dependency manifests and equivalent supported manifests", () => {
  const paths = [
    "package.json",
    "requirements.txt",
    "requirements-dev.txt",
    "pyproject.toml",
    "pom.xml",
    "Cargo.toml",
    "go.mod",
    "Gemfile",
    "composer.json",
    "pubspec.yaml",
    "deno.json",
    "Pipfile",
    "build.gradle",
    "build.gradle.kts",
  ];
  const result = scores(paths);

  for (const path of paths) {
    assert.equal(result.get(path)?.score, 30);
    assert.deepEqual(result.get(path)?.reasons, ["dependency_manifest"]);
  }

  assert.deepEqual(scores(["setup.py"]).get("setup.py"), {
    entry: entry("setup.py"),
    score: 50,
    reasons: ["dependency_manifest", "source_code"],
  });
});

test("scores supported source languages and component source, not configuration or markup", () => {
  const paths = [
    "src/index.js",
    "src/view.jsx",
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
    "src/App.vue",
    "src/App.svelte",
  ];
  const result = scores(paths);

  for (const path of paths) {
    assert.ok(result.get(path)?.reasons.includes("source_code"), path);
  }

  for (const path of [
    "config/settings.json",
    "web/index.html",
    "schemas/schema.graphql",
    "database/schema.sql",
  ]) {
    assert.equal(scores([path]).get(path)?.score, 0);
  }
});

test("recognizes entry points at conservative root and application source locations", () => {
  const paths = [
    "index.ts",
    "src/index.ts",
    "backend/src/index.ts",
    "frontend/src/main.ts",
    "apps/web/src/index.tsx",
    "src/app.py",
    "main.go",
    "Program.cs",
    "src/server.js",
  ];
  const result = scores(paths);

  for (const path of paths) {
    assert.equal(result.get(path)?.score, 45, path);
    assert.deepEqual(result.get(path)?.reasons, ["application_entry_point", "source_code"]);
  }
});

test("does not mistake nested barrels or headers for application entry points", () => {
  const paths = [
    "src/services/index.ts",
    "src/utils/index.ts",
    "src/components/index.ts",
    "src/services/main.ts",
    "packages/lib/src/index.ts",
    "src/services/src/index.ts",
    "src/index.h",
  ];
  const result = scores(paths);

  for (const path of paths) {
    assert.ok(!result.get(path)?.reasons.includes("application_entry_point"), path);
  }

  assert.equal(result.get("src/services/index.ts")?.score, 35);
  assert.equal(result.get("src/utils/index.ts")?.score, 20);
  assert.equal(result.get("src/components/index.ts")?.score, 20);
});

test("scores exact architectural directory segments once, even when nested", () => {
  const result = scores([
    "src/services/controllers/auth.ts",
    "src/routes/middleware/handlers/api/auth.ts",
    "src/models/user.ts",
    "src/repositories/user.ts",
    "src/services-old/auth.ts",
    "src/controllers2/auth.ts",
    "api-client/auth.ts",
  ]);

  assert.equal(result.get("src/services/controllers/auth.ts")?.score, 35);
  assert.deepEqual(result.get("src/services/controllers/auth.ts")?.reasons, [
    "source_code",
    "architectural_directory",
  ]);
  assert.equal(result.get("src/routes/middleware/handlers/api/auth.ts")?.score, 35);
  assert.deepEqual(result.get("src/routes/middleware/handlers/api/auth.ts")?.reasons, [
    "source_code",
    "architectural_directory",
  ]);
  assert.equal(result.get("src/models/user.ts")?.score, 35);
  assert.equal(result.get("src/repositories/user.ts")?.score, 35);
  for (const path of [
    "src/services-old/auth.ts",
    "src/controllers2/auth.ts",
    "api-client/auth.ts",
  ]) {
    assert.equal(result.get(path)?.score, 20);
  }
});

test("adds source and architecture scores while applying a single test penalty", () => {
  const result = scores([
    "src/services/controllers/auth.test.ts",
    "tests/spec/auth.ts",
    "src/__tests__/auth.ts",
    "test/auth.ts",
    "src/AuthService.test.ts",
    "src/AuthService.spec.ts",
    "tests/test_auth.py",
    "src/auth_test.go",
    "src/AuthServiceTest.java",
    "src/AUTHSERVICETEST.java",
    "src/AuthServiceTeSt.java",
    "src/TeStAuth.java",
  ]);

  assert.equal(result.get("src/services/controllers/auth.test.ts")?.score, 25);
  assert.deepEqual(result.get("src/services/controllers/auth.test.ts")?.reasons, [
    "source_code",
    "architectural_directory",
    "test_file_penalty",
  ]);
  for (const path of [
    "tests/spec/auth.ts",
    "src/__tests__/auth.ts",
    "test/auth.ts",
    "src/AuthService.test.ts",
    "src/AuthService.spec.ts",
    "tests/test_auth.py",
    "src/auth_test.go",
    "src/AuthServiceTest.java",
    "src/AUTHSERVICETEST.java",
    "src/AuthServiceTeSt.java",
    "src/TeStAuth.java",
  ]) {
    assert.equal(result.get(path)?.score, 10, path);
    assert.deepEqual(result.get(path)?.reasons, ["source_code", "test_file_penalty"]);
  }

  assert.equal(
    result
      .get("src/services/controllers/auth.test.ts")
      ?.reasons.filter((reason) => reason === "test_file_penalty").length,
    1,
  );
  assert.equal(scores(["src/latest.ts"]).get("src/latest.ts")?.score, 20);
  assert.equal(scores(["src/contest.ts"]).get("src/contest.ts")?.score, 20);
});

test("keeps README documentation additive while non-documentation files retain their own scores", () => {
  const result = scores(["docs/package.json", "docs/README.test.md", "docs/main.css"]);

  assert.deepEqual(result.get("docs/package.json"), {
    entry: entry("docs/package.json"),
    score: 30,
    reasons: ["dependency_manifest"],
  });
  assert.deepEqual(result.get("docs/README.test.md"), {
    entry: entry("docs/README.test.md"),
    score: 20,
    reasons: ["project_documentation", "test_file_penalty"],
  });
  assert.deepEqual(result.get("docs/main.css"), {
    entry: entry("docs/main.css"),
    score: -15,
    reasons: ["stylesheet_penalty"],
  });
});

test("allows zero and negative scores, including stylesheet and test penalties", () => {
  const result = scores([
    "config/settings.json",
    "Dockerfile",
    "styles/main.css",
    "styles/main.scss",
    "tests/main.scss",
  ]);

  assert.equal(result.get("config/settings.json")?.score, 0);
  assert.deepEqual(result.get("config/settings.json")?.reasons, []);
  assert.equal(result.get("Dockerfile")?.score, 0);
  assert.equal(result.get("styles/main.css")?.score, -15);
  assert.deepEqual(result.get("styles/main.css")?.reasons, ["stylesheet_penalty"]);
  assert.equal(result.get("styles/main.scss")?.score, -15);
  assert.equal(result.get("tests/main.scss")?.score, -25);
  assert.deepEqual(result.get("tests/main.scss")?.reasons, [
    "test_file_penalty",
    "stylesheet_penalty",
  ]);
});

test("matches paths and filenames case-insensitively without changing original paths", () => {
  const paths = [
    "DOCS/README.MD",
    "PACKAGE.JSON",
    "SRC/SERVICES/CONTROLLERS/Auth.TS",
    "SRC/TESTS/Auth.TS",
    "STYLES/MAIN.SCSS",
  ];
  const result = scores(paths);

  assert.equal(result.get(paths[0])?.score, 30);
  assert.equal(result.get(paths[1])?.score, 30);
  assert.equal(result.get(paths[2])?.score, 35);
  assert.equal(result.get(paths[3])?.score, 10);
  assert.equal(result.get(paths[4])?.score, -15);
  assert.deepEqual([...result.keys()].sort(), paths.sort());
});

test("sorts score descending, then size ascending, with unknown sizes last and zero valid", () => {
  const entries = [
    entry("z.ts"),
    entry("b.ts", 2),
    entry("README.md"),
    entry("a.ts", 2),
    entry("c.ts", 0),
    entry("d.ts", 1),
    entry("styles.css", 0),
  ];
  const result = prioritizeRepositoryFiles(entries);

  assert.deepEqual(
    result.map(({ entry }) => entry.path),
    ["README.md", "c.ts", "d.ts", "a.ts", "b.ts", "z.ts", "styles.css"],
  );
  assert.deepEqual(
    result.map(({ score }) => score),
    [30, 20, 20, 20, 20, 20, -15],
  );
});

test("uses deterministic alphabetical path ordering for equal score and size", () => {
  const entries = [entry("z.ts", 1), entry("b.ts", 1), entry("A.ts", 1), entry("a.ts", 1)];

  assert.deepEqual(
    prioritizeRepositoryFiles(entries).map(({ entry }) => entry.path),
    ["A.ts", "a.ts", "b.ts", "z.ts"],
  );
});

test("returns a new array, preserves metadata and references, and does not mutate frozen input", () => {
  const entries = [entry("z.ts", 10), entry("a.ts", 3), entry("README.md", 8)];
  const original = entries.map((item) => ({ ...item }));

  for (const item of entries) {
    Object.freeze(item);
  }

  Object.freeze(entries);
  const result = prioritizeRepositoryFiles(entries);

  assert.notEqual(result, entries);
  assert.deepEqual(entries, original);
  assert.equal(result[0].entry, entries[2]);
  assert.equal(result[1].entry, entries[1]);
  assert.equal(result[2].entry, entries[0]);
  assert.deepEqual(result[0].entry, original[2]);
  assert.deepEqual(prioritizeRepositoryFiles(entries), result);
});

test("handles empty input and does not perform eligibility filtering again", () => {
  assert.deepEqual(prioritizeRepositoryFiles([]), []);
  const supplied = entry("src/index.ts", 2, "tree");

  assert.deepEqual(prioritizeRepositoryFiles([supplied]), [
    {
      entry: supplied,
      score: 45,
      reasons: ["application_entry_point", "source_code"],
    },
  ]);
});

test("reports manifest mismatches with the existing eligibility filter without changing it", () => {
  const paths = ["go.mod", "Pipfile", "build.gradle", "build.gradle.kts"];
  const result = filterRepositoryFiles(paths.map((path) => entry(path)));

  assert.deepEqual(result.eligibleFiles, []);
  assert.deepEqual(
    result.excludedFiles.map(({ reason }) => reason),
    paths.map(() => "unsupported_extension"),
  );
  for (const path of paths) {
    assert.equal(scores([path]).get(path)?.score, 30);
  }
});

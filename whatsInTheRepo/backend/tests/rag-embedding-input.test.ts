import assert from "node:assert/strict";
import { test } from "node:test";

import { buildEmbeddingInput } from "../src/services/rag";

import type { CodeChunk } from "../src/services/rag";

function chunk(overrides: Partial<CodeChunk> = {}): CodeChunk {
  return {
    filePath: "src/services/auth.service.ts",
    language: "typescript",
    content: "validate() {}",
    chunkIndex: 3,
    startLine: 10,
    endLine: 12,
    sizeBytes: 12,
    ...overrides,
  };
}

test("formats complete symbol metadata in deterministic order", () => {
  const input = chunk({ symbolName: "AuthService.validate", symbolType: "method" });

  assert.equal(
    buildEmbeddingInput(input),
    "File: src/services/auth.service.ts\nLanguage: typescript\nSymbol: AuthService.validate\nSymbol type: method\n\nSource:\nvalidate() {}",
  );
});

test("omits absent or blank optional metadata independently", () => {
  const prefix = "File: src/services/auth.service.ts\nLanguage: typescript\n";

  assert.equal(buildEmbeddingInput(chunk()), `${prefix}\nSource:\nvalidate() {}`);
  for (const value of ["", " ", "\t\n"]) {
    assert.equal(
      buildEmbeddingInput(chunk({ symbolName: value, symbolType: value })),
      `${prefix}\nSource:\nvalidate() {}`,
    );
    assert.equal(
      buildEmbeddingInput(chunk({ symbolName: "AuthService.validate", symbolType: value })),
      `${prefix}Symbol: AuthService.validate\n\nSource:\nvalidate() {}`,
    );
    assert.equal(
      buildEmbeddingInput(chunk({ symbolName: value, symbolType: "method" })),
      `${prefix}Symbol type: method\n\nSource:\nvalidate() {}`,
    );
  }
});

test("includes symbol name or symbol type when only one is available", () => {
  const prefix = "File: src/services/auth.service.ts\nLanguage: typescript\n";

  assert.equal(
    buildEmbeddingInput(chunk({ symbolName: "AuthService" })),
    `${prefix}Symbol: AuthService\n\nSource:\nvalidate() {}`,
  );
  assert.equal(
    buildEmbeddingInput(chunk({ symbolType: "class" })),
    `${prefix}Symbol type: class\n\nSource:\nvalidate() {}`,
  );
});

test("preserves source whitespace, Unicode and mixed line endings exactly", () => {
  const content = " \tconst greeting = 'héllo 🌍';\r\n\t// 你好\r\n\n  ";
  const output = buildEmbeddingInput(chunk({ content }));

  assert.equal(
    output,
    `File: src/services/auth.service.ts\nLanguage: typescript\n\nSource:\n${content}`,
  );
  assert.equal(output.slice(output.indexOf("Source:\n") + "Source:\n".length), content);
});

test("preserves empty source without adding a trailing newline beyond the separator", () => {
  assert.equal(
    buildEmbeddingInput(chunk({ content: "" })),
    "File: src/services/auth.service.ts\nLanguage: typescript\n\nSource:\n",
  );
});

test("produces deterministic output without mutating frozen input", () => {
  const input = chunk({ symbolName: "AuthService.validate", symbolType: "method" });
  const original = { ...input };

  Object.freeze(input);
  assert.deepEqual(input, original);
  assert.equal(buildEmbeddingInput(input), buildEmbeddingInput(input));
  assert.deepEqual(input, original);
});

test("excludes repository ID, chunk index, line numbers and byte size", () => {
  const input = {
    ...chunk({ symbolName: "AuthService", symbolType: "class" }),
    repositoryId: "private-repository-id",
  };
  const output = buildEmbeddingInput(input);

  assert.equal(
    output,
    "File: src/services/auth.service.ts\nLanguage: typescript\nSymbol: AuthService\nSymbol type: class\n\nSource:\nvalidate() {}",
  );
  for (const excluded of [
    "private-repository-id",
    "chunkIndex",
    "startLine",
    "endLine",
    "sizeBytes",
  ]) {
    assert.equal(output.includes(excluded), false);
  }
});

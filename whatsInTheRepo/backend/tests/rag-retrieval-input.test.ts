import assert from "node:assert/strict";
import { test } from "node:test";

import {
  buildEmbeddingInput,
  formatDocumentEmbeddingInput,
  formatQueryEmbeddingInput,
} from "../src/services/rag";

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

test("formats a document title and enriched content exactly", () => {
  const input = chunk({ symbolName: "AuthService.validate", symbolType: "method" });

  assert.equal(
    formatDocumentEmbeddingInput(input),
    "title: src/services/auth.service.ts | text: File: src/services/auth.service.ts\nLanguage: typescript\nSymbol: AuthService.validate\nSymbol type: method\n\nSource:\nvalidate() {}",
  );
  assert.equal(
    formatDocumentEmbeddingInput(input),
    `title: ${input.filePath} | text: ${buildEmbeddingInput(input)}`,
  );
});

test("preserves optional symbol metadata independently and omits blank metadata", () => {
  const input = chunk({ symbolName: "AuthService" });

  assert.equal(
    formatDocumentEmbeddingInput(input),
    "title: src/services/auth.service.ts | text: File: src/services/auth.service.ts\nLanguage: typescript\nSymbol: AuthService\n\nSource:\nvalidate() {}",
  );
  const typeOnly = chunk({ symbolType: "class" });

  assert.equal(
    formatDocumentEmbeddingInput(typeOnly),
    "title: src/services/auth.service.ts | text: File: src/services/auth.service.ts\nLanguage: typescript\nSymbol type: class\n\nSource:\nvalidate() {}",
  );
  for (const symbol of [undefined, "", " ", "\t\n"]) {
    assert.equal(
      formatDocumentEmbeddingInput(chunk({ symbolName: symbol, symbolType: symbol })),
      "title: src/services/auth.service.ts | text: File: src/services/auth.service.ts\nLanguage: typescript\n\nSource:\nvalidate() {}",
    );
  }
});

test("preserves exact title, multiline source, Unicode and whitespace without mutation", () => {
  const filePath = "  src/例 🌍.ts  ";
  const content = " \tconst greeting = 'héllo 🌍';\r\n\t// 你好\r\n\n  ";
  const input = Object.freeze(
    chunk({ filePath, content, symbolName: " 例 ", symbolType: " method " }),
  );
  const before = { ...input };
  const expected = `title: ${filePath} | text: ${buildEmbeddingInput(input)}`;

  assert.equal(formatDocumentEmbeddingInput(input), expected);
  assert.equal(formatDocumentEmbeddingInput(input), formatDocumentEmbeddingInput(input));
  assert.ok(expected.endsWith(content));
  assert.deepEqual(input, before);
});

test("formats exact query instructions and preserves valid query text without modification", () => {
  const query = "  find the auth handler 🌍\r\n\tand 你好\n ";

  assert.equal(formatQueryEmbeddingInput(query), `task: code retrieval | query: ${query}`);
  assert.equal(formatQueryEmbeddingInput(query), formatQueryEmbeddingInput(query));
  assert.equal(formatQueryEmbeddingInput("find"), "task: code retrieval | query: find");
  assert.equal(
    formatQueryEmbeddingInput("task: custom | query: nested"),
    "task: code retrieval | query: task: custom | query: nested",
  );
});

test("rejects non-string and whitespace-only queries before formatting", () => {
  for (const query of [
    "",
    " ",
    "\t\n\r",
    "\u00a0\u2003",
    undefined,
    null,
    0,
    true,
    {},
    [],
    new String("query"),
  ]) {
    assert.throws(
      () => Reflect.apply(formatQueryEmbeddingInput, undefined, [query]),
      (error: unknown) => {
        assert.ok(error instanceof TypeError);
        assert.equal(error.message, "Embedding query must be a non-empty string.");

        return true;
      },
    );
  }
});

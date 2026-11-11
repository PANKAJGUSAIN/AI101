import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test } from "node:test";

import { chunkFile, chunkText, DEFAULT_CHUNKING_CONFIG, parseSource } from "../src/services/rag";
import { createChunkDispatcher } from "../src/services/rag/chunking/dispatcher";

import type {
  ChunkingConfig,
  CodeChunk,
  ParseFailureReason,
  ParseSourceResult,
} from "../src/services/rag";

const config: ChunkingConfig = { targetChunkSizeBytes: 20, maxChunkSizeBytes: 35, overlapBytes: 4 };
const source = "function a() {}\nfunction b() {}";

function successful(): Extract<ParseSourceResult, { ok: true }> {
  return {
    ok: true,
    language: "javascript",
    rootNode: {
      type: "program",
      startIndex: 0,
      endIndex: 0,
      startPosition: { row: 0, column: 0 },
      endPosition: { row: 0, column: 0 },
      isNamed: true,
      isMissing: false,
      isError: false,
      hasError: false,
      children: [],
    },
    hasError: false,
    syntaxErrors: [],
  };
}

function expectedText(
  content: string,
  filePath: string,
  language: string,
  limits = config,
): CodeChunk[] {
  return chunkText(content, filePath, language, limits);
}

function metadata(chunks: CodeChunk[], filePath: string, language: string): void {
  chunks.forEach((chunk, index) => {
    assert.equal(chunk.chunkIndex, index);
    assert.equal(chunk.filePath, filePath);
    assert.equal(chunk.language, language);
    assert.equal(chunk.sizeBytes, Buffer.byteLength(chunk.content, "utf8"));
    assert.ok(chunk.sizeBytes <= config.maxChunkSizeBytes);
  });
}

test("dispatches supported paths to syntax and preserves original arguments and empty syntax results", async () => {
  const tree = successful();
  const calls: unknown[][] = [];
  const chunks = [
    {
      filePath: "original",
      language: "custom",
      content: "syntax",
      chunkIndex: 0,
      startLine: 1,
      endLine: 1,
      sizeBytes: 6,
      symbolName: "a",
    },
  ];
  const dispatcher = createChunkDispatcher({
    parse: async (...args) => {
      calls.push(["parse", ...args]);

      return tree;
    },
    syntax: (...args) => {
      calls.push(["syntax", ...args]);

      return chunks;
    },
    text: () => {
      throw new Error("must not call text");
    },
  });

  assert.deepEqual(await dispatcher(source, "src/file.JS", "custom-language", config), {
    strategy: "syntax",
    chunks,
  });
  assert.deepEqual(calls, [
    ["parse", source, "src/file.JS"],
    ["syntax", source, "src/file.JS", "custom-language", tree.rootNode, config],
  ]);
  const empty = createChunkDispatcher({ parse: async () => tree, syntax: () => [] });

  assert.deepEqual(await empty(source, "src/file.js", "javascript"), {
    strategy: "syntax",
    chunks: [],
  });
});

test("uses whole-file text for unsupported languages and forwards original metadata", async () => {
  const dispatcher = createChunkDispatcher({
    parse: async () => {
      throw new Error("must not parse");
    },
    syntax: () => {
      throw new Error("must not chunk syntax");
    },
  });
  const result = await dispatcher(source, "docs/file.py", "python", config);

  assert.deepEqual(result, {
    strategy: "text",
    chunks: expectedText(source, "docs/file.py", "python"),
    fallbackReason: "unsupported_language",
  });
  metadata(result.chunks, "docs/file.py", "python");
});

test("propagates every parser failure reason and never calls syntax", async () => {
  for (const reason of [
    "unsupported_language",
    "initialization_failed",
    "grammar_load_failed",
    "parsing_failed",
  ] as ParseFailureReason[]) {
    const calls: string[] = [];
    const dispatcher = createChunkDispatcher({
      parse: async () => {
        calls.push("parse");

        return { ok: false, reason, message: "sensitive" };
      },
      syntax: () => {
        calls.push("syntax");
        throw new Error("sensitive");
      },
    });
    const result = await dispatcher(source, "src/file.ts", "typescript", config);

    assert.deepEqual(result, {
      strategy: "text",
      chunks: expectedText(source, "src/file.ts", "typescript"),
      fallbackReason: reason,
    });
    assert.deepEqual(calls, ["parse"]);
  }
});

test("maps unexpected parser exceptions to parsing_failed without exposing exception messages", async () => {
  const dispatcher = createChunkDispatcher({
    parse: async () => {
      throw new Error("sensitive source");
    },
    syntax: () => {
      throw new Error("must not call syntax");
    },
  });
  const result = await dispatcher(source, "src/file.ts", "typescript", config);

  assert.deepEqual(result, {
    strategy: "text",
    chunks: expectedText(source, "src/file.ts", "typescript"),
    fallbackReason: "parsing_failed",
  });
});

test("uses whole-file text when parsing succeeds with syntax errors", async () => {
  const dispatcher = createChunkDispatcher({
    parse: async () => ({ ...successful(), hasError: true }),
    syntax: () => {
      throw new Error("must not call syntax");
    },
  });
  const result = await dispatcher(source, "src/file.ts", "typescript", config);

  assert.deepEqual(result, {
    strategy: "text",
    chunks: expectedText(source, "src/file.ts", "typescript"),
    fallbackReason: "syntax_errors",
  });
});

test("falls back atomically if syntax chunking throws and does not expose partial output", async () => {
  const partial = [
    {
      filePath: "src/file.ts",
      language: "typescript",
      content: "partial",
      chunkIndex: 0,
      startLine: 1,
      endLine: 1,
      sizeBytes: 7,
    },
  ];
  let textCalls = 0;
  const dispatcher = createChunkDispatcher({
    parse: async () => successful(),
    syntax: () => {
      partial.push({ ...partial[0], content: "sensitive" });
      throw new Error("sensitive");
    },
    text: (...args) => {
      textCalls++;

      return chunkText(...args);
    },
  });
  const result = await dispatcher(source, "src/file.ts", "typescript", config);

  assert.deepEqual(result, {
    strategy: "text",
    chunks: expectedText(source, "src/file.ts", "typescript"),
    fallbackReason: "syntax_chunking_failed",
  });
  assert.ok(
    result.chunks.every((chunk) => chunk.content !== "partial" && chunk.content !== "sensitive"),
  );
  assert.equal(textCalls, 1);
});

test("empty and whitespace-only source return empty text without a fallback or dependency calls", async () => {
  const dispatcher = createChunkDispatcher({
    parse: async () => {
      throw new Error("must not parse");
    },
    syntax: () => {
      throw new Error("must not chunk syntax");
    },
    text: () => {
      throw new Error("must not chunk text");
    },
  });

  for (const content of ["", " \n\t\r"]) {
    assert.deepEqual(await dispatcher(content, "file.ts", "typescript"), {
      strategy: "text",
      chunks: [],
    });
    assert.deepEqual(await dispatcher(content, "file.py", "python"), {
      strategy: "text",
      chunks: [],
    });
  }
});

test("validates configuration before empty input, language detection and dependency calls", async () => {
  let calls = 0;
  const dispatcher = createChunkDispatcher({
    parse: async () => {
      calls++;

      return successful();
    },
    text: () => {
      calls++;

      return [];
    },
  });

  for (const limits of [
    { ...config, targetChunkSizeBytes: 3 },
    { ...config, maxChunkSizeBytes: 19 },
    { ...config, overlapBytes: 20 },
  ]) {
    await assert.rejects(
      dispatcher("", "file.py", "python", limits),
      /targetChunkSizeBytes|maxChunkSizeBytes|overlapBytes/,
    );
    await assert.rejects(
      dispatcher(source, "file.ts", "typescript", limits),
      /targetChunkSizeBytes|maxChunkSizeBytes|overlapBytes/,
    );
  }

  assert.equal(calls, 0);
});

test("propagates errors thrown by text fallback without rewriting them", async () => {
  const failure = new Error("text fallback failure");
  const dispatcher = createChunkDispatcher({
    parse: async () => ({ ok: false, reason: "parsing_failed", message: "parser failure" }),
    text: () => {
      throw failure;
    },
  });

  await assert.rejects(dispatcher(source, "file.ts", "typescript"), (error) => error === failure);
  await assert.rejects(dispatcher(source, "file.py", "python"), (error) => error === failure);
});

test("forwards custom config, default config and original arguments to the fallback", async () => {
  const calls: unknown[][] = [];
  const dispatcher = createChunkDispatcher({
    text: (...args) => {
      calls.push(args);

      return chunkText(...args);
    },
  });

  await dispatcher(source, "file.py", "custom language", config);
  await dispatcher(source, "file.py", "custom language");
  assert.deepEqual(calls, [
    [source, "file.py", "custom language", config],
    [source, "file.py", "custom language", DEFAULT_CHUNKING_CONFIG],
  ]);
  assert.equal(calls[0][3], config);
});

test("real JavaScript, TypeScript and TSX use syntax and preserve source, metadata and byte limits", async () => {
  for (const [path, language, text] of [
    ["src/file.js", "javascript", "function a() { return '😀'; }\nfunction b() { return 2; }"],
    [
      "src/file.ts",
      "typescript",
      "interface User { name: string }\nfunction b(): number { return 2; }",
    ],
    ["src/file.tsx", "tsx", "const View = (name: string) => <div>{name}</div>;\nfunction b() {}"],
  ] as const) {
    const result = await chunkFile(text, path, language, config);

    assert.equal(result.strategy, "syntax");
    assert.equal(result.fallbackReason, undefined);
    assert.equal(result.chunks.map((chunk) => chunk.content).join(""), text);
    metadata(result.chunks, path, language);
    assert.ok(result.chunks.some((chunk) => chunk.symbolName === "b"));
  }
});

test("real unsupported language and syntax errors fall back to whole-file text", async () => {
  const unsupported = await chunkFile(source, "docs/file.py", "python", config);

  assert.deepEqual(unsupported, {
    strategy: "text",
    chunks: expectedText(source, "docs/file.py", "python"),
    fallbackReason: "unsupported_language",
  });
  const invalid = "const value = ;";
  const syntax = await chunkFile(invalid, "src/file.ts", "typescript", config);

  assert.deepEqual(syntax, {
    strategy: "text",
    chunks: expectedText(invalid, "src/file.ts", "typescript"),
    fallbackReason: "syntax_errors",
  });
  const parsed = await parseSource(invalid, "src/file.ts");

  assert.ok(parsed.ok && parsed.hasError);
});

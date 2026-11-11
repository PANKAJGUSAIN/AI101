import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test } from "node:test";

import { fetchGitHubBlobBytes } from "../src/services/github";
import {
  createFileProcessor,
  formatDocumentEmbeddingInput,
  processRepositoryFile,
} from "../src/services/rag";

import type { TestContext } from "node:test";
import type { RepositoryTreeEntry } from "../src/services/github";
import type {
  ChunkingConfig,
  FileProcessingResult,
  PrioritizedRepositoryFile,
} from "../src/services/rag";

function entry(path = "src/file.ts", size?: number): RepositoryTreeEntry {
  return { path, type: "blob", sha: "blob-sha", ...(size === undefined ? {} : { size }) };
}

function selected(
  path = "src/file.ts",
  type: RepositoryTreeEntry["type"] = "blob",
): PrioritizedRepositoryFile {
  return { entry: { ...entry(path, 999), type }, score: 35, reasons: ["source_code"] };
}

function success(result: FileProcessingResult): Extract<FileProcessingResult, { ok: true }> {
  assert.ok(result.ok);

  return result;
}

function mockGitHub(t: TestContext, body: unknown): void {
  t.mock.method(global, "fetch", async (url: string | URL | Request) => {
    assert.equal(String(url), "https://api.github.com/repos/owner/repo/git/blobs/blob-sha");

    return Response.json(body);
  });
}

test("fetches raw bytes, validates actual size, chunks syntax and formats each chunk in order", async (t) => {
  const source = "function a() {}\nfunction b() {}";
  const file = selected();

  mockGitHub(t, { content: Buffer.from(source).toString("base64"), encoding: "base64" });
  const result = success(await processRepositoryFile("owner", "repo", file));

  assert.equal(result.file, file);
  assert.equal(result.sizeBytes, Buffer.byteLength(source));
  assert.equal(result.strategy, "syntax");
  assert.equal(result.fallbackReason, undefined);
  assert.deepEqual(
    result.chunks.map((chunk) => chunk.symbolName),
    ["a", "b"],
  );
  assert.deepEqual(result.embeddingInputs, result.chunks.map(formatDocumentEmbeddingInput));
  assert.deepEqual(result.chunks.map((chunk) => chunk.content).join(""), source);
  assert.ok(result.embeddingInputs[0].includes("Symbol: a"));
  assert.ok(result.embeddingInputs[1].includes("Symbol: b"));
});

test("uses real text fallback for unsupported paths and syntax errors", async (t) => {
  const source = "plain documentation";

  mockGitHub(t, { content: Buffer.from(source).toString("base64"), encoding: "base64" });
  const unsupported = success(
    await processRepositoryFile("owner", "repo", selected("docs/file.txt")),
  );

  assert.equal(unsupported.strategy, "text");
  assert.equal(unsupported.fallbackReason, "unsupported_language");
  assert.equal(unsupported.chunks[0].language, "text");

  mockGitHub(t, { content: Buffer.from("const x = ;").toString("base64"), encoding: "base64" });
  const syntax = success(await processRepositoryFile("owner", "repo", selected()));

  assert.equal(syntax.strategy, "text");
  assert.equal(syntax.fallbackReason, "syntax_errors");
});

test("preserves GitHub failures and never validates, chunks or formats after them", async () => {
  const calls: string[] = [];
  const failure = {
    ok: false,
    statusCode: 404,
    message: "GitHub repository blob was not found or is inaccessible.",
  } as const;
  const file = selected();
  const process = createFileProcessor({
    fetchBytes: async (...args) => {
      calls.push("fetch");
      assert.deepEqual(args, ["owner", "repo", "blob-sha"]);

      return failure;
    },
    validate: () => {
      calls.push("validate");
      throw new Error("not called");
    },
    chunk: async () => {
      calls.push("chunk");
      throw new Error("not called");
    },
    format: () => {
      calls.push("format");
      throw new Error("not called");
    },
  });

  assert.deepEqual(await process("owner", "repo", file), {
    ok: false,
    file,
    stage: "retrieval",
    reason: "retrieval_failed",
    statusCode: 404,
    message: failure.message,
  });
  assert.deepEqual(calls, ["fetch"]);
});

test("returns validation failures and never chunks or formats after them", async () => {
  const calls: string[] = [];

  for (const [bytes, reason] of [
    [Buffer.alloc(0), "empty_content"],
    [Buffer.from(" \n\t"), "empty_content"],
    [Buffer.from([0x61, 0x00]), "binary_content"],
    [Buffer.from([0xff]), "invalid_encoding"],
    [Buffer.from("too large"), "file_size_limit"],
  ] as const) {
    const file = selected();
    const process = createFileProcessor({
      fetchBytes: async () => {
        calls.push("fetch");

        return { ok: true, data: { bytes } };
      },
      chunk: async () => {
        calls.push("chunk");
        throw new Error("not called");
      },
      format: () => {
        calls.push("format");
        throw new Error("not called");
      },
    });

    assert.deepEqual(await process("owner", "repo", file, { maxFileSizeBytes: 3 }), {
      ok: false,
      file,
      stage: "validation",
      reason,
    });
  }

  assert.deepEqual(calls, Array(5).fill("fetch"));
});

test("validates exact byte boundaries and preserves Unicode and whitespace in chunks and inputs", async (t) => {
  const source = " \tconst greeting = 'héllo 🌍';\r\n ";
  const bytes = Buffer.from(source);

  mockGitHub(t, { content: bytes.toString("base64"), encoding: "base64" });
  const result = success(
    await processRepositoryFile("owner", "repo", selected(), { maxFileSizeBytes: bytes.length }),
  );

  assert.equal(result.sizeBytes, bytes.length);
  assert.equal(result.chunks.map((chunk) => chunk.content).join(""), source);
  assert.equal(result.embeddingInputs[0], formatDocumentEmbeddingInput(result.chunks[0]));
  assert.ok(result.embeddingInputs[0].endsWith(source));
});

test("forwards custom chunking config and language to dispatcher and formatting is positional", async () => {
  const config: ChunkingConfig = {
    targetChunkSizeBytes: 8,
    maxChunkSizeBytes: 12,
    overlapBytes: 2,
  };
  const chunks = ["first", "second"].map((content, chunkIndex) => ({
    filePath: "custom",
    language: "custom-language",
    content,
    chunkIndex,
    startLine: 1,
    endLine: 1,
    sizeBytes: content.length,
  }));
  const calls: unknown[][] = [];
  const process = createFileProcessor({
    fetchBytes: async () => ({ ok: true, data: { bytes: Buffer.from("source") } }),
    chunk: async (...args) => {
      calls.push(args);

      return { strategy: "text", chunks, fallbackReason: "unsupported_language" };
    },
    format: (chunk) => `formatted:${chunk.content}`,
  });
  const result = success(
    await process("owner", "repo", selected("custom"), {
      language: "custom-language",
      chunkingConfig: config,
    }),
  );

  assert.deepEqual(calls, [["source", "custom", "custom-language", config]]);
  assert.deepEqual(result.chunks, chunks);
  assert.deepEqual(result.embeddingInputs, ["formatted:first", "formatted:second"]);
  assert.equal(result.fallbackReason, "unsupported_language");
});

test("handles unexpected retrieval, validation, chunking and formatting failures safely", async () => {
  for (const stage of ["retrieval", "validation", "processing"] as const) {
    const calls: string[] = [];
    const file = selected();
    const process = createFileProcessor({
      fetchBytes: async () => {
        calls.push("fetch");
        if (stage === "retrieval") {
          throw new Error("sensitive source");
        }

        return { ok: true, data: { bytes: Buffer.from("source") } };
      },
      validate: () => {
        calls.push("validate");
        if (stage === "validation") {
          throw new Error("sensitive source");
        }

        return { valid: true, content: "source", sizeBytes: 6 };
      },
      chunk: async () => {
        calls.push("chunk");
        throw new Error("sensitive source");
      },
      format: () => {
        calls.push("format");
        throw new Error("not called");
      },
    });
    const result = await process("owner", "repo", file);

    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.file, file);
      assert.equal(result.stage, stage);
      assert.equal(result.reason, "unexpected_error");
      assert.ok(!result.message?.includes("sensitive"));
    }

    assert.deepEqual(
      calls,
      stage === "retrieval"
        ? ["fetch"]
        : stage === "validation"
          ? ["fetch", "validate"]
          : ["fetch", "validate", "chunk"],
    );
  }

  const process = createFileProcessor({
    fetchBytes: async () => ({ ok: true, data: { bytes: Buffer.from("source") } }),
    chunk: async () => ({
      strategy: "syntax",
      chunks: [
        {
          filePath: "src/file.ts",
          language: "typescript",
          content: "source",
          chunkIndex: 0,
          startLine: 1,
          endLine: 1,
          sizeBytes: 6,
        },
      ],
    }),
    format: () => {
      throw new Error("sensitive source");
    },
  });
  const file = selected();

  assert.deepEqual(await process("owner", "repo", file), {
    ok: false,
    file,
    stage: "processing",
    reason: "unexpected_error",
    message: "Unable to process repository file.",
  });
});

test("rejects non-blob metadata before fetching, validating, chunking or formatting", async () => {
  const file = selected("src/folder", "tree");
  const calls: string[] = [];
  const process = createFileProcessor({
    fetchBytes: async () => {
      calls.push("fetch");
      throw new Error("not called");
    },
    validate: () => {
      calls.push("validate");
      throw new Error("not called");
    },
    chunk: async () => {
      calls.push("chunk");
      throw new Error("not called");
    },
    format: () => {
      calls.push("format");
      throw new Error("not called");
    },
  });
  const result = await process("owner", "repo", file);

  assert.deepEqual(result, { ok: false, file, stage: "validation", reason: "not_a_file" });
  assert.ok(!result.ok && result.file === file);
  assert.deepEqual(calls, []);
});

test("does not mutate selected metadata and keeps the original file reference", async () => {
  const file = Object.freeze(selected());

  Object.freeze(file.entry);
  Object.freeze(file.reasons);
  const process = createFileProcessor({
    fetchBytes: async () => ({ ok: true, data: { bytes: Buffer.from("source") } }),
  });
  const result = success(await process("owner", "repo", file));

  assert.equal(result.file, file);
  assert.deepEqual(file, selected());
});

test("uses the shared raw GitHub service and preserves its API failure result", async (t) => {
  const calls: string[] = [];

  t.mock.method(global, "fetch", async () => {
    calls.push("github");

    return Response.json({ message: "sensitive" }, { status: 404 });
  });
  const direct = await fetchGitHubBlobBytes("owner", "repo", "blob-sha");
  const file = selected();
  const processed = await processRepositoryFile("owner", "repo", file);

  assert.ok(!direct.ok);
  assert.deepEqual(processed, {
    ok: false,
    file,
    stage: "retrieval",
    reason: "retrieval_failed",
    statusCode: direct.statusCode,
    message: direct.message,
  });
  assert.deepEqual(calls, ["github", "github"]);
});

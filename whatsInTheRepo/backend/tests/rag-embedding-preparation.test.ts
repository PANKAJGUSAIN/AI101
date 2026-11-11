import assert from "node:assert/strict";
import { test } from "node:test";

import { DEFAULT_EMBEDDING_BATCH_CONFIG, prepareRepositoryEmbeddings } from "../src/services/rag";

import type { CodeChunk, EmbeddingBatchConfig, FileProcessingSuccess } from "../src/services/rag";

function chunk(filePath: string, chunkIndex: number): CodeChunk {
  return {
    filePath,
    language: "typescript",
    content: `chunk ${chunkIndex}`,
    chunkIndex,
    startLine: chunkIndex + 1,
    endLine: chunkIndex + 1,
    sizeBytes: 7,
  };
}

function file(path: string, inputs: string[], count = inputs.length): FileProcessingSuccess {
  return {
    ok: true,
    file: { entry: { path, sha: `sha:${path}`, type: "blob" }, score: 1, reasons: [path] },
    sizeBytes: 10,
    strategy: "text",
    chunks: Array.from({ length: count }, (_, index) => chunk(path, index)),
    embeddingInputs: inputs,
  };
}

function limits(overrides: Partial<EmbeddingBatchConfig> = {}): EmbeddingBatchConfig {
  return { maxTokensPerInput: 20, maxTokensPerBatch: 20, maxInputsPerBatch: 20, ...overrides };
}

test("flattens files and chunks in order and maps global indexes to original files and chunks", () => {
  const files = [file("first.ts", ["a", "bb"]), file("empty.ts", []), file("second.ts", ["ccc"])];
  const result = prepareRepositoryEmbeddings(files, limits());

  assert.deepEqual(result.batches, [
    {
      inputs: [
        { inputIndex: 0, text: "a", estimatedTokens: 1 },
        { inputIndex: 1, text: "bb", estimatedTokens: 2 },
        { inputIndex: 2, text: "ccc", estimatedTokens: 3 },
      ],
      totalEstimatedTokens: 6,
    },
  ]);
  assert.deepEqual([...result.inputToChunk.keys()], [0, 1, 2]);
  assert.deepEqual(
    [...result.inputToChunk.values()],
    [
      { file: files[0].file, chunk: files[0].chunks[0] },
      { file: files[0].file, chunk: files[0].chunks[1] },
      { file: files[2].file, chunk: files[2].chunks[0] },
    ],
  );
  assert.strictEqual(result.inputToChunk.get(0)?.file, files[0].file);
  assert.strictEqual(result.inputToChunk.get(0)?.chunk, files[0].chunks[0]);
  assert.deepEqual(result.rejectedInputs, []);
});

test("preserves rejection reasons, token estimates and original chunks across files", () => {
  const files = [file("first.ts", ["a", "abcde"]), file("second.ts", ["", "abcdefg", "b"])];
  const result = prepareRepositoryEmbeddings(
    files,
    limits({ maxTokensPerInput: 6, maxTokensPerBatch: 4 }),
  );

  assert.deepEqual(result.rejectedInputs, [
    {
      inputIndex: 1,
      reason: "batch_token_limit",
      estimatedTokens: 5,
      file: files[0].file,
      chunk: files[0].chunks[1],
    },
    { inputIndex: 2, reason: "invalid_input", file: files[1].file, chunk: files[1].chunks[0] },
    {
      inputIndex: 3,
      reason: "input_token_limit",
      estimatedTokens: 7,
      file: files[1].file,
      chunk: files[1].chunks[1],
    },
  ]);
  assert.deepEqual(
    result.batches[0].inputs.map((input) => input.inputIndex),
    [0, 4],
  );
  assert.equal(result.inputToChunk.size, 5);
});

test("honors token and count batch boundaries without renumbering chunks", () => {
  const files = [file("a.ts", ["aaa", "bbb"]), file("b.ts", ["cc", "d"])];
  const byTokens = prepareRepositoryEmbeddings(files, limits({ maxTokensPerBatch: 5 }));

  assert.deepEqual(
    byTokens.batches.map((batch) => [
      batch.inputs.map((input) => input.inputIndex),
      batch.totalEstimatedTokens,
    ]),
    [
      [[0], 3],
      [[1, 2], 5],
      [[3], 1],
    ],
  );
  const byCount = prepareRepositoryEmbeddings(files, limits({ maxInputsPerBatch: 2 }));

  assert.deepEqual(
    byCount.batches.map((batch) => batch.inputs.map((input) => input.inputIndex)),
    [
      [0, 1],
      [2, 3],
    ],
  );
  const empty = prepareRepositoryEmbeddings(
    [file("empty.ts", []), ...files],
    limits({ maxInputsPerBatch: 1 }),
  );

  assert.deepEqual(
    empty.batches.map((batch) => batch.inputs[0].inputIndex),
    [0, 1, 2, 3],
  );
});

test("rejects mismatched arrays before planning and does not mutate earlier files", () => {
  const files = [file("first.ts", ["a"]), file("mismatch.ts", ["b"], 2)];

  assert.throws(
    () => prepareRepositoryEmbeddings(files, limits()),
    /matching chunks and embedding inputs/,
  );
  assert.throws(
    () => prepareRepositoryEmbeddings([file("other.ts", ["a", "b"], 1)], limits()),
    /matching/,
  );
  assert.throws(() => prepareRepositoryEmbeddings([file("none.ts", [], 1)], limits()), /matching/);
  assert.deepEqual(files[0].embeddingInputs, ["a"]);
});

test("returns empty batches, mapping and rejections for empty files or empty chunks", () => {
  const expected = { batches: [], inputToChunk: new Map(), rejectedInputs: [] };

  assert.deepEqual(prepareRepositoryEmbeddings([]), expected);
  assert.deepEqual(prepareRepositoryEmbeddings([file("empty.ts", [])]), expected);
  assert.deepEqual(prepareRepositoryEmbeddings([], DEFAULT_EMBEDDING_BATCH_CONFIG), expected);
});

test("uses default budgets and preserves Unicode and original embedding strings", () => {
  const text = "  héllo 🌍\r\n  ";
  const result = prepareRepositoryEmbeddings([file("unicode.ts", [text])]);

  assert.equal(result.batches[0].inputs[0].text, text);
  assert.equal(result.batches[0].inputs[0].estimatedTokens, 17);
  assert.equal(result.inputToChunk.get(0)?.file.entry.path, "unicode.ts");
});

test("does not mutate frozen input data or config and is deterministic", () => {
  const original = file("frozen.ts", ["a", "", "b"]);

  for (const chunk of original.chunks) {
    Object.freeze(chunk);
  }

  Object.freeze(original.chunks);
  Object.freeze(original.embeddingInputs);
  Object.freeze(original.file.entry);
  Object.freeze(original.file.reasons);
  Object.freeze(original.file);
  Object.freeze(original);
  const files = Object.freeze([original]);
  const config = Object.freeze(limits());
  const before = structuredClone(files);

  assert.deepEqual(
    prepareRepositoryEmbeddings(files, config),
    prepareRepositoryEmbeddings(files, config),
  );
  assert.deepEqual(files, before);
  assert.deepEqual(config, limits());
});

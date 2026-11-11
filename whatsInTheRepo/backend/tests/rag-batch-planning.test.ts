import assert from "node:assert/strict";
import { test } from "node:test";

import { DEFAULT_EMBEDDING_BATCH_CONFIG, planEmbeddingBatches } from "../src/services/rag";

import type { EmbeddingBatchConfig, EmbeddingBatchPlan } from "../src/services/rag";

const config = (overrides: Partial<EmbeddingBatchConfig> = {}): EmbeddingBatchConfig => ({
  maxTokensPerInput: 20,
  maxTokensPerBatch: 20,
  maxInputsPerBatch: 10,
  ...overrides,
});

const input = (inputIndex: number, text: string, estimatedTokens: number) => ({
  inputIndex,
  text,
  estimatedTokens,
});

test("exposes conservative defaults and handles empty input arrays without empty batches", () => {
  assert.deepEqual(DEFAULT_EMBEDDING_BATCH_CONFIG, {
    maxTokensPerInput: 8000,
    maxTokensPerBatch: 10000,
    maxInputsPerBatch: 20,
  });
  assert.deepEqual(planEmbeddingBatches([], DEFAULT_EMBEDDING_BATCH_CONFIG), {
    batches: [],
    rejectedInputs: [],
  });
  assert.deepEqual(planEmbeddingBatches(["", " \n"], config()), {
    batches: [],
    rejectedInputs: [
      { inputIndex: 0, reason: "invalid_input" },
      { inputIndex: 1, reason: "invalid_input" },
    ],
  });
});

test("plans single inputs and preserves the original text without trimming", () => {
  assert.deepEqual(planEmbeddingBatches([" x \n"], config()), {
    batches: [{ inputs: [input(0, " x \n", 4)], totalEstimatedTokens: 4 }],
    rejectedInputs: [],
  });
});

test("uses greedy sequential batching and accurate totals without backfilling earlier batches", () => {
  assert.deepEqual(
    planEmbeddingBatches(["aaa", "bbb", "cc", "d"], config({ maxTokensPerBatch: 5 })),
    {
      batches: [
        { inputs: [input(0, "aaa", 3)], totalEstimatedTokens: 3 },
        { inputs: [input(1, "bbb", 3), input(2, "cc", 2)], totalEstimatedTokens: 5 },
        { inputs: [input(3, "d", 1)], totalEstimatedTokens: 1 },
      ],
      rejectedInputs: [],
    },
  );
});

test("finalizes batches at the input-count limit even when token budget remains", () => {
  assert.deepEqual(
    planEmbeddingBatches(["a", "b", "c", "d", "e"], config({ maxInputsPerBatch: 2 })),
    {
      batches: [
        { inputs: [input(0, "a", 1), input(1, "b", 1)], totalEstimatedTokens: 2 },
        { inputs: [input(2, "c", 1), input(3, "d", 1)], totalEstimatedTokens: 2 },
        { inputs: [input(4, "e", 1)], totalEstimatedTokens: 1 },
      ],
      rejectedInputs: [],
    },
  );
});

test("accepts inputs and batches exactly equal to token and input-count limits", () => {
  const limits = config({ maxTokensPerInput: 4, maxTokensPerBatch: 4, maxInputsPerBatch: 2 });

  assert.deepEqual(planEmbeddingBatches(["abcd", "e", "fgh"], limits), {
    batches: [
      { inputs: [input(0, "abcd", 4)], totalEstimatedTokens: 4 },
      { inputs: [input(1, "e", 1), input(2, "fgh", 3)], totalEstimatedTokens: 4 },
    ],
    rejectedInputs: [],
  });
});

test("rejects oversized inputs independently and continues filling the current batch", () => {
  const limits = config({ maxTokensPerInput: 6, maxTokensPerBatch: 4 });

  assert.deepEqual(planEmbeddingBatches(["a", "abcde", "b", "abcdefg", "", null, "c"], limits), {
    batches: [
      { inputs: [input(0, "a", 1), input(2, "b", 1), input(6, "c", 1)], totalEstimatedTokens: 3 },
    ],
    rejectedInputs: [
      { inputIndex: 1, reason: "batch_token_limit", estimatedTokens: 5 },
      { inputIndex: 3, reason: "input_token_limit", estimatedTokens: 7 },
      { inputIndex: 4, reason: "invalid_input" },
      { inputIndex: 5, reason: "invalid_input" },
    ],
  });
  assert.deepEqual(planEmbeddingBatches(["abcd"], config({ maxTokensPerInput: 3 })), {
    batches: [],
    rejectedInputs: [{ inputIndex: 0, reason: "input_token_limit", estimatedTokens: 4 }],
  });
  assert.deepEqual(
    planEmbeddingBatches(["abcd"], config({ maxTokensPerInput: 3, maxTokensPerBatch: 3 })),
    {
      batches: [],
      rejectedInputs: [{ inputIndex: 0, reason: "input_token_limit", estimatedTokens: 4 }],
    },
  );
});

test("rejects non-strings, blank strings and sparse entries without estimated tokens", () => {
  const inputs = [undefined, 0, true, {}, [], new String("x"), "", " \t\n\r", "\u00a0\u2003", "ok"];
  const plan = planEmbeddingBatches(inputs, config());

  assert.deepEqual(
    plan.rejectedInputs,
    inputs.slice(0, -1).map((_, inputIndex) => ({
      inputIndex,
      reason: "invalid_input",
    })),
  );
  assert.deepEqual(plan.batches, [{ inputs: [input(9, "ok", 2)], totalEstimatedTokens: 2 }]);

  // eslint-disable-next-line no-sparse-arrays -- Verify that a missing input keeps its original index.
  const sparse = ["a", , "b"];

  assert.deepEqual(planEmbeddingBatches(sparse, config()), {
    batches: [{ inputs: [input(0, "a", 1), input(2, "b", 1)], totalEstimatedTokens: 2 }],
    rejectedInputs: [{ inputIndex: 1, reason: "invalid_input" }],
  });
});

test("estimates Unicode by UTF-8 bytes while preserving text and original indexes", () => {
  const inputs = ["é", "हिंदी", "😀", "e\u0301", " x "];

  assert.deepEqual(
    planEmbeddingBatches(inputs, config({ maxTokensPerInput: 15, maxTokensPerBatch: 20 })),
    {
      batches: [
        { inputs: [input(0, "é", 2), input(1, "हिंदी", 15)], totalEstimatedTokens: 17 },
        {
          inputs: [input(2, "😀", 4), input(3, "e\u0301", 3), input(4, " x ", 3)],
          totalEstimatedTokens: 10,
        },
      ],
      rejectedInputs: [],
    },
  );
  assert.deepEqual(
    planEmbeddingBatches(["😀"], config({ maxTokensPerInput: 4, maxTokensPerBatch: 3 })),
    {
      batches: [],
      rejectedInputs: [{ inputIndex: 0, reason: "batch_token_limit", estimatedTokens: 4 }],
    },
  );
});

test("validates every configuration field as a positive safe integer", () => {
  const fields = ["maxTokensPerInput", "maxTokensPerBatch", "maxInputsPerBatch"] as const;
  const invalid = [
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    -Infinity,
    Number.MAX_SAFE_INTEGER + 1,
    "2",
    null,
    undefined,
  ];

  for (const field of fields) {
    for (const value of invalid) {
      assert.throws(
        () => Reflect.apply(planEmbeddingBatches, undefined, [[], { ...config(), [field]: value }]),
        (error: unknown) => error instanceof TypeError && error.message.includes(field),
      );
    }
  }

  for (const value of [undefined, null, [], "config", 1]) {
    assert.throws(() => Reflect.apply(planEmbeddingBatches, undefined, [[], value]), TypeError);
  }

  for (const value of [undefined, null, "text", {}]) {
    assert.throws(
      () => Reflect.apply(planEmbeddingBatches, undefined, [value, config()]),
      TypeError,
    );
  }

  assert.deepEqual(
    planEmbeddingBatches(
      ["x"],
      config({
        maxTokensPerInput: Number.MAX_SAFE_INTEGER,
        maxTokensPerBatch: Number.MAX_SAFE_INTEGER,
        maxInputsPerBatch: Number.MAX_SAFE_INTEGER,
      }),
    ),
    {
      batches: [{ inputs: [input(0, "x", 1)], totalEstimatedTokens: 1 }],
      rejectedInputs: [],
    },
  );
});

test("uses the documented application defaults for token and count budgets", () => {
  const plan = planEmbeddingBatches(
    ["a".repeat(8000), "b".repeat(2000), "c".repeat(8000)],
    DEFAULT_EMBEDDING_BATCH_CONFIG,
  );

  assert.deepEqual(
    plan.batches.map((batch) => [batch.inputs.length, batch.totalEstimatedTokens]),
    [
      [2, 10000],
      [1, 8000],
    ],
  );
  const count = planEmbeddingBatches(
    Array.from({ length: 21 }, () => "x"),
    DEFAULT_EMBEDDING_BATCH_CONFIG,
  );

  assert.deepEqual(
    count.batches.map((batch) => batch.inputs.length),
    [20, 1],
  );
});

test("is deterministic and does not mutate frozen input arrays or configuration", () => {
  const inputs = Object.freeze(["  a ", "b", "", "c"]);
  const limits = Object.freeze(config({ maxTokensPerBatch: 5 }));
  const expectedInputs = [...inputs];
  const expectedLimits = { ...limits };
  const first: EmbeddingBatchPlan = planEmbeddingBatches(inputs, limits);

  assert.deepEqual(first, planEmbeddingBatches(inputs, limits));
  assert.deepEqual(inputs, expectedInputs);
  assert.deepEqual(limits, expectedLimits);
  assert.notEqual(first.batches, planEmbeddingBatches(inputs, limits).batches);
  assert.notEqual(first.batches[0].inputs, planEmbeddingBatches(inputs, limits).batches[0].inputs);
});

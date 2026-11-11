import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test } from "node:test";

import { estimateTokenCount } from "../src/services/rag";

test("estimates ASCII text and source code as one token per byte", () => {
  assert.equal(estimateTokenCount("hello"), 5);
  assert.equal(estimateTokenCount("ASCII 123!"), 10);
  assert.equal(estimateTokenCount("let x = 1;"), 10);
  assert.equal(estimateTokenCount("const n = 1;\nreturn n;"), 22);
});

test("counts every whitespace character and preserves multiline endings", () => {
  assert.equal(estimateTokenCount(" \t\n\r"), 4);
  assert.equal(estimateTokenCount("  "), 2);
  assert.equal(estimateTokenCount("a\nb\r\nc\rd"), 8);
  assert.equal(estimateTokenCount(" x \n"), 4);
  assert.equal(estimateTokenCount(""), 0);
});

test("counts UTF-8 bytes for accented characters without normalizing them", () => {
  assert.equal(estimateTokenCount("é"), 2);
  assert.equal(estimateTokenCount("café"), 5);
  assert.equal(estimateTokenCount("e\u0301"), 3);
  assert.notEqual(estimateTokenCount("é"), estimateTokenCount("e\u0301"));
});

test("counts UTF-8 bytes for Hindi characters and combined text", () => {
  assert.equal(estimateTokenCount("हिंदी"), 15);
  assert.equal(estimateTokenCount("नमस्ते"), 18);
  assert.equal(estimateTokenCount("aé😀"), 7);
});

test("counts multi-byte emojis, including joined and flag sequences", () => {
  assert.equal(estimateTokenCount("😀"), 4);
  assert.equal(estimateTokenCount("🚀"), 4);
  assert.equal(estimateTokenCount("👩‍💻"), 11);
  assert.equal(estimateTokenCount("🇮🇳"), 8);
});

test("is synchronous and deterministic", () => {
  const text = "  const greeting = 'नमस्ते 😀';\n";
  const expected = 46;

  for (let index = 0; index < 3; index++) {
    const result = estimateTokenCount(text);

    assert.equal(typeof result, "number");
    assert.equal(result, expected);
  }
});

test("rejects non-string values, including buffers and boxed strings, with TypeError", () => {
  const invalid: unknown[] = [
    undefined,
    null,
    0,
    1,
    true,
    {},
    [],
    ["text"],
    Buffer.from("text"),
    new String("text"),
    Symbol("text"),
    1n,
    () => "text",
  ];

  for (const value of invalid) {
    assert.throws(() => Reflect.apply(estimateTokenCount, undefined, [value]), {
      name: "TypeError",
      message: "Token estimation input must be a string.",
    });
  }
});

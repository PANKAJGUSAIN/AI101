import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test } from "node:test";

import { validateFileContent } from "../src/services/rag";

import type { ContentValidationResult } from "../src/services/rag";

const encoder = new TextEncoder();

function bytes(content: string): Uint8Array {
  return encoder.encode(content);
}

test("accepts valid ASCII source code", () => {
  const source = "export function add(a, b) { return a + b; }\n";

  assert.deepEqual(validateFileContent(bytes(source), 100), {
    valid: true,
    content: source,
    sizeBytes: bytes(source).byteLength,
  });
});

test("accepts Unicode and reports original multibyte byte size", () => {
  const source = "const greeting = 'héllo 🌍'; // 你好\n";
  const input = bytes(source);

  assert.ok(input.byteLength > source.length);
  assert.deepEqual(validateFileContent(input, input.byteLength), {
    valid: true,
    content: source,
    sizeBytes: input.byteLength,
  });
});

test("rejects empty byte arrays and whitespace-only decoded content", () => {
  assert.deepEqual(validateFileContent(new Uint8Array(), 10), {
    valid: false,
    reason: "empty_content",
  });
  for (const content of [" ", "\n\r\t", " \u00a0\u2003 "]) {
    assert.deepEqual(validateFileContent(bytes(content), 100), {
      valid: false,
      reason: "empty_content",
    });
  }
});

test("preserves source whitespace and line breaks without trimming or normalizing", () => {
  const source = " \tconst value = 1;  \r\n\n  // keep this spacing\t\n ";
  const input = bytes(source);

  assert.deepEqual(validateFileContent(input, input.byteLength), {
    valid: true,
    content: source,
    sizeBytes: input.byteLength,
  });
});

test("rejects null bytes anywhere in the byte array", () => {
  for (const input of [
    new Uint8Array([0x00]),
    new Uint8Array([0x61, 0x00, 0x62]),
    new Uint8Array([0x61, 0x62, 0x00]),
  ]) {
    assert.deepEqual(validateFileContent(input, input.byteLength), {
      valid: false,
      reason: "binary_content",
    });
  }
});

test("rejects invalid UTF-8 sequences with strict decoding", () => {
  for (const input of [
    new Uint8Array([0xff]),
    new Uint8Array([0xc3, 0x28]),
    new Uint8Array([0xe2, 0x82]),
    new Uint8Array([0xed, 0xa0, 0x80]),
    new Uint8Array([0xf0, 0x28, 0x8c, 0xbc]),
  ]) {
    assert.deepEqual(validateFileContent(input, 100), { valid: false, reason: "invalid_encoding" });
  }
});

test("accepts exact size limits and rejects files exceeding the limit", () => {
  const input = bytes("abc");

  assert.deepEqual(validateFileContent(input, 3), { valid: true, content: "abc", sizeBytes: 3 });
  assert.deepEqual(validateFileContent(input, 2), { valid: false, reason: "file_size_limit" });
  assert.deepEqual(validateFileContent(input, 0), { valid: false, reason: "file_size_limit" });
});

test("allows zero-valued limits only for empty input and still reports empty content", () => {
  assert.deepEqual(validateFileContent(new Uint8Array(), 0), {
    valid: false,
    reason: "empty_content",
  });
  assert.deepEqual(validateFileContent(bytes("a"), 0), { valid: false, reason: "file_size_limit" });
});

test("rejects invalid size-limit configurations descriptively", () => {
  for (const limit of [
    -1,
    0.5,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
    "10",
    null,
    undefined,
  ]) {
    assert.throws(
      () => Reflect.apply(validateFileContent, undefined, [bytes("a"), limit]),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.ok(error.message.includes("maxFileSizeBytes"));
        assert.ok(error.message.includes("safe integer"));

        return true;
      },
    );
  }

  assert.deepEqual(validateFileContent(bytes("a"), Number.MAX_SAFE_INTEGER), {
    valid: true,
    content: "a",
    sizeBytes: 1,
  });
});

test("applies validation failure precedence", () => {
  assert.throws(() => validateFileContent(new Uint8Array([0x00]), -1), /maxFileSizeBytes/);
  assert.deepEqual(validateFileContent(new Uint8Array([0xff, 0x00]), 1), {
    valid: false,
    reason: "file_size_limit",
  });
  assert.deepEqual(validateFileContent(new Uint8Array([0xff, 0x00]), 2), {
    valid: false,
    reason: "binary_content",
  });
  assert.deepEqual(validateFileContent(new Uint8Array([0xff]), 1), {
    valid: false,
    reason: "invalid_encoding",
  });
  assert.deepEqual(validateFileContent(new Uint8Array(), 0), {
    valid: false,
    reason: "empty_content",
  });
});

test("supports Buffer inputs and does not mutate Uint8Array or Buffer views", () => {
  const backing = Buffer.from("xxhello yy");
  const buffer = backing.subarray(2, 7);
  const array = new Uint8Array([0x68, 0x69]);
  const bufferBefore = [...backing];
  const arrayBefore = [...array];

  assert.deepEqual(validateFileContent(buffer, 5), { valid: true, content: "hello", sizeBytes: 5 });
  assert.deepEqual(validateFileContent(array, 2), { valid: true, content: "hi", sizeBytes: 2 });
  assert.deepEqual([...backing], bufferBefore);
  assert.deepEqual([...array], arrayBefore);
});

test("returns a typed result without modifying bytes on failed validation", () => {
  const input = new Uint8Array([0x61, 0x00, 0xff]);
  const before = [...input];
  const result: ContentValidationResult = validateFileContent(input, 3);

  assert.deepEqual(result, { valid: false, reason: "binary_content" });
  assert.deepEqual([...input], before);
});

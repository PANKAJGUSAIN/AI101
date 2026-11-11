import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test } from "node:test";

import { chunkText, DEFAULT_CHUNKING_CONFIG } from "../src/services/rag";

import type { ChunkingConfig, CodeChunk } from "../src/services/rag";

const filePath = "src/例.ts";
const language = "typescript";

function config(overrides: Partial<ChunkingConfig> = {}): ChunkingConfig {
  return { targetChunkSizeBytes: 8, maxChunkSizeBytes: 12, overlapBytes: 0, ...overrides };
}

function chunk(content: string, options = config()): CodeChunk[] {
  return chunkText(content, filePath, language, options);
}

function size(content: string): number {
  return Buffer.byteLength(content, "utf8");
}

function check(chunks: CodeChunk[], source: string, maximum: number, overlapBytes = 0): void {
  let covered = 0;

  chunks.forEach((item, index) => {
    assert.equal(item.filePath, filePath);
    assert.equal(item.language, language);
    assert.equal(item.chunkIndex, index);
    assert.equal(item.sizeBytes, size(item.content));
    assert.ok(item.sizeBytes <= maximum);
    assert.ok(item.content.length > 0);
    assert.ok(!("symbolName" in item));
    assert.ok(!("symbolType" in item));
    assert.ok(
      !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(item.content),
    );
    let overlap = 0;

    if (index === chunks.length - 1) {
      overlap = item.content.length - (source.length - covered);
      assert.ok(overlap >= 0 && size(item.content.slice(0, overlap)) <= overlapBytes);
    } else {
      for (let candidate = Math.min(covered, item.content.length); candidate > 0; candidate--) {
        if (
          size(item.content.slice(0, candidate)) <= overlapBytes &&
          source.slice(covered - candidate, covered - candidate + item.content.length) ===
            item.content
        ) {
          overlap = candidate;
          break;
        }
      }
    }

    assert.equal(
      source.slice(covered - overlap, covered - overlap + item.content.length),
      item.content,
    );
    assert.ok(item.content.length > overlap);
    covered += item.content.length - overlap;
  });
  assert.equal(covered, source.length);
}

test("returns no chunks for empty and whitespace-only source but validates config first", () => {
  for (const source of ["", " ", "\r\n\t \n", "\u00a0\u2003"]) {
    assert.deepEqual(chunk(source), []);
  }

  assert.throws(() => chunk("", config({ targetChunkSizeBytes: 3 })), /targetChunkSizeBytes/);
});

test("preserves complete content below and exactly at the maximum without splitting or overlap", () => {
  for (const source of ["abc", "abc def ghij", "  a\n\nb  ", "a\r\nb\r\n"]) {
    if (size(source) > 12) {
      continue;
    }

    const chunks = chunk(source, config({ overlapBytes: 7 }));

    assert.deepEqual(chunks, [
      {
        filePath,
        language,
        content: source,
        chunkIndex: 0,
        startLine: 1,
        endLine: 1 + (source.match(/\r\n|\n/g)?.length ?? 0) - (source.endsWith("\n") ? 1 : 0),
        sizeBytes: size(source),
      },
    ]);
  }

  assert.equal(chunk("123456789012").length, 1);
  assert.deepEqual(
    chunk("1234567890123").map((item) => item.content),
    ["12345678", "90123"],
  );
});

test("uses blank lines before single newlines and whitespace and groups adjacent small sections", () => {
  assert.deepEqual(
    chunk("aa\n\nbb\n\ncc\n\n", config({ targetChunkSizeBytes: 7, maxChunkSizeBytes: 10 })).map(
      (item) => item.content,
    ),
    ["aa\n\n", "bb\n\ncc\n\n"],
  );
  assert.deepEqual(
    chunk("aa\nbb\ncc\n", config({ targetChunkSizeBytes: 6, maxChunkSizeBytes: 8 })).map(
      (item) => item.content,
    ),
    ["aa\nbb\n", "cc\n"],
  );
  assert.deepEqual(
    chunk("aa bb cc dd", config({ targetChunkSizeBytes: 6, maxChunkSizeBytes: 8 })).map(
      (item) => item.content,
    ),
    ["aa bb ", "cc dd"],
  );
});

test("treats Unicode whitespace as a boundary without normalizing it", () => {
  const source = "aa\u2003bb\u00a0cc";
  const chunks = chunk(source, config({ targetChunkSizeBytes: 8, maxChunkSizeBytes: 8 }));

  assert.deepEqual(
    chunks.map((item) => item.content),
    ["aa\u2003", "bb\u00a0cc"],
  );
  check(chunks, source, 8);
});

test("recurses into oversized sections without dropping separators or indentation", () => {
  const source = "a\n\nbbbb cccc dddd\n  ee\n\tff";
  const chunks = chunk(source, config({ targetChunkSizeBytes: 8, maxChunkSizeBytes: 10 }));

  assert.ok(chunks.some((item) => item.content.includes("\n\n")));
  assert.equal(chunks.map((item) => item.content).join(""), source);
  check(chunks, source, 10);
});

test("splits oversized lines without whitespace at Unicode code-point boundaries", () => {
  const source = "abcdefghijklmnopqrstuvwx";
  const chunks = chunk(source, config({ targetChunkSizeBytes: 4, maxChunkSizeBytes: 4 }));

  assert.deepEqual(
    chunks.map((item) => item.content),
    ["abcd", "efgh", "ijkl", "mnop", "qrst", "uvwx"],
  );
  check(chunks, source, 4);
});

test("preserves multibyte Unicode and emoji without splitting surrogate pairs", () => {
  const sources = ["🌍🌍🌍🌍🌍", "你好你好你好", "ééééééééé", "a🌍b你好c🌍d"];

  for (const source of sources) {
    const chunks = chunk(source, config({ targetChunkSizeBytes: 4, maxChunkSizeBytes: 4 }));

    check(chunks, source, 4);
    assert.ok(chunks.every((item) => size(item.content) <= 4));
  }
});

test("handles mixed ASCII and Unicode, including a four-byte code point at a tight limit", () => {
  const source = "a🌍bc你好def🌍g";
  const chunks = chunk(
    source,
    config({ targetChunkSizeBytes: 4, maxChunkSizeBytes: 5, overlapBytes: 2 }),
  );

  check(chunks, source, 5, 2);
  assert.ok(chunks.some((item) => item.content.includes("🌍")));
  assert.ok(chunks.some((item) => item.content.includes("你") || item.content.includes("好")));
});

test("zero overlap preserves exact source order and coverage", () => {
  const source = "one two\nthree\n\nfour five six";
  const chunks = chunk(source, config({ targetChunkSizeBytes: 8, maxChunkSizeBytes: 10 }));

  assert.equal(chunks.map((item) => item.content).join(""), source);
  check(chunks, source, 10);
});

test("configured overlap is limited and preserves forward progress and complete coverage", () => {
  const source = "abcdefghijklmnopqrstuvwx";
  const chunks = chunk(
    source,
    config({ targetChunkSizeBytes: 8, maxChunkSizeBytes: 8, overlapBytes: 3 }),
  );

  assert.deepEqual(
    chunks.map((item) => item.content),
    ["abcdefgh", "fghijklm", "klmnopqr", "qrstuvwx"],
  );
  for (let index = 1; index < chunks.length; index++) {
    const previous = chunks[index - 1].content;
    const current = chunks[index].content;
    const overlap = previous.slice(index === chunks.length - 1 ? -2 : -3);

    assert.equal(current.slice(0, overlap.length), overlap);
  }

  check(chunks, source, 8, 3);
});

test("reduces overlap at Unicode boundaries and when the next code point fills the maximum", () => {
  const source = "🌍🌍🌍🌍";
  const chunks = chunk(
    source,
    config({ targetChunkSizeBytes: 4, maxChunkSizeBytes: 4, overlapBytes: 3 }),
  );

  assert.deepEqual(
    chunks.map((item) => item.content),
    ["🌍", "🌍", "🌍", "🌍"],
  );
  const mixed = chunk(
    "你好abc🌍🌍xy",
    config({ targetChunkSizeBytes: 7, maxChunkSizeBytes: 7, overlapBytes: 6 }),
  );

  check(mixed, "你好abc🌍🌍xy", 7, 6);
});

test("prefers overlapping content at meaningful boundaries when available", () => {
  const source = "aa bb cc dd ee ff gg";
  const chunks = chunk(
    source,
    config({ targetChunkSizeBytes: 8, maxChunkSizeBytes: 9, overlapBytes: 3 }),
  );

  assert.ok(chunks.some((item) => item.content.startsWith("bb ")));
  check(chunks, source, 9, 3);
});

test("tracks LF and CRLF original line numbers for chunks and overlapping ranges", () => {
  const source = "abc\nabc\nabc\nabc";
  const chunks = chunk(
    source,
    config({ targetChunkSizeBytes: 8, maxChunkSizeBytes: 8, overlapBytes: 3 }),
  );

  assert.deepEqual(
    chunks.map(({ startLine, endLine }) => [startLine, endLine]),
    [
      [1, 2],
      [2, 4],
    ],
  );
  const windows = "a\r\nb\r\nc\r\nd\r\ne";
  const crlf = chunk(windows, config({ targetChunkSizeBytes: 4, maxChunkSizeBytes: 4 }));

  assert.deepEqual(
    crlf.map(({ content, startLine, endLine }) => [content, startLine, endLine]),
    [
      ["a\r\n", 1, 1],
      ["b\r\n", 2, 2],
      ["c\r\n", 3, 3],
      ["d\r\ne", 4, 5],
    ],
  );
  check(crlf, windows, 4);
});

test("handles repeated identical source text without substring-based position lookup", () => {
  const source = "same\nsame\nsame\nsame\nsame";
  const chunks = chunk(source, config({ targetChunkSizeBytes: 5, maxChunkSizeBytes: 5 }));

  assert.deepEqual(
    chunks.map(({ content, startLine, endLine }) => [content, startLine, endLine]),
    [
      ["same\n", 1, 1],
      ["same\n", 2, 2],
      ["same\n", 3, 3],
      ["same\n", 4, 4],
      ["same", 5, 5],
    ],
  );
  check(chunks, source, 5);
});

test("reports exact UTF-8 byte sizes and sequential indexes for every chunk", () => {
  const source = "é\n🌍 你好\nsame same\n".repeat(8);
  const chunks = chunk(
    source,
    config({ targetChunkSizeBytes: 12, maxChunkSizeBytes: 16, overlapBytes: 4 }),
  );

  check(chunks, source, 16, 4);
  assert.deepEqual(
    chunks.map((item) => item.chunkIndex),
    chunks.map((_, index) => index),
  );
  assert.ok(chunks.some((item) => item.sizeBytes > item.content.length));
});

test("enforces maximum byte size for long ASCII, Unicode and mixed sources", () => {
  for (const source of ["x".repeat(400), "é🌍你".repeat(100), "a 🌍b\n\n你好 ccc\t".repeat(50)]) {
    for (const maximum of [4, 5, 9, 16]) {
      const chunks = chunk(
        source,
        config({
          targetChunkSizeBytes: 4,
          maxChunkSizeBytes: maximum,
          overlapBytes: 3,
        }),
      );

      check(chunks, source, maximum, 3);
    }
  }
});

test("uses public defaults, is deterministic and does not mutate configuration", () => {
  const options = Object.freeze(
    config({ targetChunkSizeBytes: 9, maxChunkSizeBytes: 13, overlapBytes: 3 }),
  );
  const source = "first\n\nsecond third 🌍\nfourth fifth";

  assert.deepEqual(chunk(source, options), chunk(source, options));
  assert.deepEqual(
    options,
    config({ targetChunkSizeBytes: 9, maxChunkSizeBytes: 13, overlapBytes: 3 }),
  );
  assert.deepEqual(DEFAULT_CHUNKING_CONFIG, {
    targetChunkSizeBytes: 2048,
    maxChunkSizeBytes: 4096,
    overlapBytes: 256,
  });
  assert.deepEqual(chunkText(source, filePath, language), chunk(source, DEFAULT_CHUNKING_CONFIG));
});

test("retains forward progress and complete coverage over varied deterministic input", () => {
  let seed = 12345;
  const alphabet = ["a", "b", " ", "\n", "é", "你", "🌍", "\t"];

  for (let iteration = 0; iteration < 30; iteration++) {
    let source = "start";

    for (let index = 0; index < 120; index++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      source += alphabet[seed % alphabet.length];
    }

    const maximum = 4 + (iteration % 13);
    const target = 4 + (iteration % (maximum - 3));
    const overlap = iteration % target;
    const chunks = chunk(
      source,
      config({
        targetChunkSizeBytes: target,
        maxChunkSizeBytes: maximum,
        overlapBytes: overlap,
      }),
    );

    check(chunks, source, maximum, overlap);
    assert.deepEqual(
      chunks,
      chunk(
        source,
        config({
          targetChunkSizeBytes: target,
          maxChunkSizeBytes: maximum,
          overlapBytes: overlap,
        }),
      ),
    );
  }
});

test("rejects invalid configuration values descriptively before processing content", () => {
  const invalid: [string, unknown][] = [
    ["targetChunkSizeBytes", 3],
    ["targetChunkSizeBytes", 4.5],
    ["targetChunkSizeBytes", NaN],
    ["targetChunkSizeBytes", Infinity],
    ["targetChunkSizeBytes", Number.MAX_SAFE_INTEGER + 1],
    ["maxChunkSizeBytes", 3],
    ["maxChunkSizeBytes", "8"],
    ["maxChunkSizeBytes", null],
    ["overlapBytes", -1],
    ["overlapBytes", 8],
    ["overlapBytes", 9],
    ["overlapBytes", undefined],
  ];

  for (const [key, value] of invalid) {
    const options = { ...config(), [key]: value };

    assert.throws(
      () => Reflect.apply(chunkText, undefined, ["", filePath, language, options]),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.ok(error.message.includes(key));

        return true;
      },
    );
  }

  assert.throws(
    () => Reflect.apply(chunkText, undefined, ["", filePath, language, null]),
    /configuration/,
  );
  assert.deepEqual(
    chunk("ok", config({ targetChunkSizeBytes: 4, maxChunkSizeBytes: 4, overlapBytes: 3 })),
    [
      {
        filePath,
        language,
        content: "ok",
        chunkIndex: 0,
        startLine: 1,
        endLine: 1,
        sizeBytes: 2,
      },
    ],
  );
});

import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test } from "node:test";

import { chunkSyntax, chunkText, parseSource } from "../src/services/rag";
import { chunkTextRanges } from "../src/services/rag/chunking/text-chunking";

import type { ChunkingConfig, CodeChunk, SyntaxNode } from "../src/services/rag";

const filePath = "src/example.ts";

function config(overrides: Partial<ChunkingConfig> = {}): ChunkingConfig {
  return { targetChunkSizeBytes: 40, maxChunkSizeBytes: 80, overlapBytes: 0, ...overrides };
}

function node(
  type: string,
  startIndex: number,
  endIndex: number,
  children: SyntaxNode[] = [],
  name?: string,
): SyntaxNode {
  return {
    type,
    startIndex,
    endIndex,
    children,
    ...(name === undefined ? {} : { name }),
    isNamed: true,
    isMissing: false,
    isError: false,
    hasError: false,
    startPosition: { row: 0, column: startIndex },
    endPosition: { row: 0, column: endIndex },
  };
}

async function parsed(source: string, path = filePath): Promise<SyntaxNode> {
  const result = await parseSource(source, path);

  assert.ok(result.ok);
  assert.equal(result.hasError, false);

  return result.rootNode;
}

function size(content: string): number {
  return Buffer.byteLength(content, "utf8");
}

function coverage(chunks: CodeChunk[], source: string, maximum: number, overlap = 0): void {
  let cursor = 0;

  chunks.forEach((chunk, index) => {
    assert.equal(chunk.chunkIndex, index);
    assert.equal(chunk.filePath, filePath);
    assert.equal(chunk.sizeBytes, size(chunk.content));
    assert.ok(chunk.sizeBytes <= maximum);
    assert.ok(chunk.content.length > 0);
    assert.ok(
      !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(
        chunk.content,
      ),
    );
    let found = false;

    for (let start = Math.max(0, cursor - overlap); start <= cursor; start++) {
      if (source.slice(start, start + chunk.content.length) === chunk.content) {
        if (index > 0 && start === cursor && chunk.content.length === 0) {
          continue;
        }

        cursor = Math.max(cursor, start + chunk.content.length);
        found = true;
        break;
      }
    }

    assert.ok(found, `chunk ${index} is not a contiguous original range: ${chunk.content}`);
  });
  assert.equal(cursor, source.length);
}

function lineRanges(source: string): number[] {
  const starts = [0];

  for (let index = 0; index < source.length; index++) {
    if (source[index] === "\r" && source[index + 1] === "\n") {
      index++;
      starts.push(index + 1);
    } else if (source[index] === "\r" || source[index] === "\n") {
      starts.push(index + 1);
    }
  }

  return starts;
}

function lineAt(starts: number[], offset: number): number {
  return starts.filter((start) => start <= offset).length;
}

function checkLines(chunks: CodeChunk[], source: string): void {
  const starts = lineRanges(source);
  let cursor = 0;

  for (const chunk of chunks) {
    let position = -1;

    for (let start = cursor; start >= 0; start--) {
      if (source.slice(start, start + chunk.content.length) === chunk.content) {
        position = start;
        if (start + chunk.content.length > cursor) {
          break;
        }
      }
    }

    assert.ok(position >= 0);
    assert.equal(chunk.startLine, lineAt(starts, position));
    assert.equal(chunk.endLine, lineAt(starts, position + chunk.content.length - 1));
    cursor = position + chunk.content.length;
  }
}

test("keeps small functions and classes whole and independent even when the file fits the maximum", async () => {
  const source = "function a() { return 1; }\nfunction b() { return 2; }\nclass C {}";
  const root = await parsed(source);
  const chunks = chunkSyntax(
    source,
    filePath,
    "typescript",
    root,
    config({ maxChunkSizeBytes: 200 }),
  );

  assert.deepEqual(
    chunks.map((chunk) => chunk.symbolName),
    ["a", "b", "C"],
  );
  assert.deepEqual(
    chunks.map((chunk) => chunk.symbolType),
    ["function", "function", "class"],
  );
  assert.equal(chunks[0].content, "function a() { return 1; }\n");
  assert.equal(chunks[1].content, "function b() { return 2; }\n");
  assert.equal(chunks[2].content, "class C {}");
  coverage(chunks, source, 200);
});

test("groups adjacent imports and small non-symbol statements toward the target without combining symbols", async () => {
  const source =
    "import a from 'a';\nimport b from 'b';\nconst x = 1;\nconst y = 2;\nfunction f() {}";
  const root = await parsed(source);
  const chunks = chunkSyntax(
    source,
    filePath,
    "typescript",
    root,
    config({ targetChunkSizeBytes: 70, maxChunkSizeBytes: 100 }),
  );

  assert.deepEqual(
    chunks.map((chunk) => [chunk.content, chunk.symbolName]),
    [
      ["import a from 'a';\nimport b from 'b';\nconst x = 1;\nconst y = 2;\n", undefined],
      ["function f() {}", "f"],
    ],
  );
  coverage(chunks, source, 100);
});

test("recognizes arrow and function expressions, anonymous defaults and exported wrappers", async () => {
  const source =
    "const arrow = () => 1;\nconst expression = function inner() {};\nexport const x = () => 2;\nexport default function() {}";
  const root = await parsed(source);
  const chunks = chunkSyntax(
    source,
    filePath,
    "typescript",
    root,
    config({ maxChunkSizeBytes: 200 }),
  );

  assert.deepEqual(
    chunks.map((chunk) => [chunk.symbolName, chunk.symbolType]),
    [
      ["arrow", "function"],
      ["expression", "function"],
      ["x", "function"],
      [undefined, "function"],
    ],
  );
  assert.ok(chunks[2].content.includes("export const x"));
  assert.ok(chunks[3].content.includes("export default function"));
  coverage(chunks, source, 200);
});

test("associates adjacent documentation comments but not comments across blank lines", async () => {
  const source =
    "// unrelated\n\n/** docs */\n// detail\nexport function f() {}\n\n// separate\n\nclass C {}";
  const root = await parsed(source);
  const chunks = chunkSyntax(
    source,
    filePath,
    "typescript",
    root,
    config({ maxChunkSizeBytes: 200 }),
  );

  assert.ok(
    chunks.some(
      (chunk) =>
        chunk.symbolName === "f" &&
        chunk.content.includes("/** docs */\n// detail\nexport function f()"),
    ),
  );
  assert.ok(chunks.some((chunk) => chunk.content.includes("// unrelated")));
  assert.ok(chunks.some((chunk) => chunk.content.includes("// separate")));
  assert.ok(chunks.find((chunk) => chunk.symbolName === "C")?.content.startsWith("class"));
  coverage(chunks, source, 200);
});

test("attaches documentation to the first fragment of an oversized declaration when it fits", async () => {
  const source =
    "/** docs */\nfunction f() {\n  const x = 'abcdefghijklmnopqrstuvwx';\n  return x;\n}";
  const root = await parsed(source);
  const chunks = chunkSyntax(
    source,
    filePath,
    "typescript",
    root,
    config({ targetChunkSizeBytes: 25, maxChunkSizeBytes: 35 }),
  );

  assert.ok(chunks[0].content.includes("/** docs */\nfunction f()"));
  assert.equal(chunks[0].symbolName, "f");
  coverage(chunks, source, 35);
});

test("splits oversized classes at members while preserving class wrappers and method symbols", async () => {
  const source =
    "export class AuthService {\n  constructor() { const x = 1; }\n  login() { return 'login'; }\n  refreshToken() { return 'refresh'; }\n}";
  const root = await parsed(source);
  const chunks = chunkSyntax(
    source,
    filePath,
    "typescript",
    root,
    config({ targetChunkSizeBytes: 35, maxChunkSizeBytes: 55 }),
  );

  assert.ok(chunks.some((chunk) => chunk.content.includes("export class AuthService")));
  assert.ok(chunks.some((chunk) => chunk.symbolName === "AuthService.constructor"));
  assert.ok(
    chunks.some(
      (chunk) => chunk.symbolName === "AuthService.login" && chunk.content.includes("login()"),
    ),
  );
  assert.ok(
    chunks.some(
      (chunk) =>
        chunk.symbolName === "AuthService.refreshToken" && chunk.content.includes("refreshToken()"),
    ),
  );
  assert.ok(chunks.at(-1)?.content.includes("}"));
  coverage(chunks, source, 55);
});

test("splits oversized methods and functions at statements and retains enclosing metadata", async () => {
  const source =
    "class AuthService { login() {\n  const a = 'aaaaaaa';\n  const b = 'bbbbbbb';\n  return a + b;\n} }\nfunction outer() {\n  const c = 'ccccccc';\n  function inner() { return c; }\n  return inner();\n}";
  const root = await parsed(source);
  const chunks = chunkSyntax(
    source,
    filePath,
    "typescript",
    root,
    config({ targetChunkSizeBytes: 35, maxChunkSizeBytes: 50 }),
  );

  assert.ok(
    chunks.some(
      (chunk) => chunk.symbolName === "AuthService.login" && chunk.content.includes("login()"),
    ),
  );
  assert.ok(
    chunks.some(
      (chunk) => chunk.symbolName === "outer.inner" && chunk.content.includes("function inner"),
    ),
  );
  assert.ok(
    chunks.some((chunk) => chunk.symbolName === "outer" && chunk.content.includes("return inner")),
  );
  coverage(chunks, source, 50);
});

test("uses text fallback for oversized indivisible syntax and applies overlap only inside it", async () => {
  const source = "const text = '" + "abcdefghij".repeat(10) + "';\nfunction separate() {}";
  const root = await parsed(source);
  const chunks = chunkSyntax(
    source,
    filePath,
    "typescript",
    root,
    config({ targetChunkSizeBytes: 15, maxChunkSizeBytes: 20, overlapBytes: 4 }),
  );

  assert.ok(chunks.length > 3);
  assert.ok(chunks.some((chunk) => chunk.content.includes("abcdefgh")));
  assert.ok(chunks.some((chunk) => chunk.content.includes("function separate")));
  coverage(chunks, source, 20, 4);
  checkLines(chunks, source);
});

test("recognizes TypeScript interfaces, enums and type aliases with real grammar", async () => {
  const source =
    "export interface User { name: string }\ntype Id = string;\nenum Kind { A, B }\nexport class Service {}";
  const root = await parsed(source);
  const chunks = chunkSyntax(
    source,
    filePath,
    "typescript",
    root,
    config({ maxChunkSizeBytes: 100 }),
  );

  assert.deepEqual(
    chunks.map((chunk) => [chunk.symbolName, chunk.symbolType]),
    [
      ["User", "interface"],
      ["Id", "type_alias"],
      ["Kind", "enum"],
      ["Service", "class"],
    ],
  );
  coverage(chunks, source, 100);
});

test("recognizes JSX and TSX functions and preserves JSX source text", async () => {
  for (const [path, source] of [
    ["src/view.jsx", "export function View() { return <div title='x'><span /></div>; }"],
    ["src/view.tsx", "const View = (name: string) => <div>{name}<span /></div>;"],
  ]) {
    const root = await parsed(source, path);
    const chunks = chunkSyntax(
      source,
      filePath,
      "typescript",
      root,
      config({ maxChunkSizeBytes: 100 }),
    );

    assert.deepEqual(
      chunks.map((chunk) => chunk.symbolName),
      ["View"],
    );
    assert.equal(chunks[0].content, source);
    coverage(chunks, source, 100);
  }
});

test("tracks UTF-16 offsets and UTF-8 sizes around emoji and non-English source", async () => {
  const source = "const prefix = '😀é';\nfunction target() { return '你好🌍'; }\nconst end = 1;";
  const root = await parsed(source);
  const chunks = chunkSyntax(
    source,
    filePath,
    "typescript",
    root,
    config({ maxChunkSizeBytes: 100 }),
  );

  assert.ok(
    chunks.some((chunk) => chunk.symbolName === "target" && chunk.content.includes("你好🌍")),
  );
  assert.ok(chunks.some((chunk) => chunk.sizeBytes > chunk.content.length));
  coverage(chunks, source, 100);
  checkLines(chunks, source);
});

test("handles LF, CRLF and lone CR with original-file line numbers", async () => {
  for (const ending of ["\n", "\r\n", "\r"]) {
    const source = `function a() {}${ending}function b() {}${ending}const x = 1;${ending}`;
    const root = await parsed(source);
    const chunks = chunkSyntax(
      source,
      filePath,
      "typescript",
      root,
      config({ maxChunkSizeBytes: 100 }),
    );

    assert.deepEqual(
      chunks.map((chunk) => [chunk.startLine, chunk.endLine]),
      [
        [1, 1],
        [2, 2],
        [3, 3],
      ],
    );
    coverage(chunks, source, 100);
  }
});

test("preserves leading and trailing whitespace and whitespace-only regions in nonempty files", async () => {
  const source = "  \n" + " ".repeat(70) + "\nfunction f() {}\n  ";
  const root = await parsed(source);
  const chunks = chunkSyntax(
    source,
    filePath,
    "typescript",
    root,
    config({ targetChunkSizeBytes: 10, maxChunkSizeBytes: 15 }),
  );

  assert.equal(chunks.map((chunk) => chunk.content).join(""), source);
  coverage(chunks, source, 15);
});

test("returns no chunks for empty and whitespace-only input and validates config first", async () => {
  for (const source of ["", " \n\t\r\n"]) {
    const root = await parsed(source);

    assert.deepEqual(chunkSyntax(source, filePath, "typescript", root), []);
  }

  assert.throws(
    () =>
      chunkSyntax("", filePath, "typescript", node("program", 0, 0), config({ overlapBytes: 40 })),
    /overlapBytes/,
  );
});

test("rejects inconsistent, overlapping, repeated and error-bearing syntax ranges", () => {
  const source = "abcdefghij";

  for (const root of [
    node("program", -1, 10),
    node("program", 0, 11),
    node("program", 5, 4),
    node("program", 1, 9),
    node("program", 0, 0),
    node("program", 0, 10, [node("identifier", 2, 8), node("identifier", 5, 10)]),
    node("program", 0, 10, [node("identifier", 0, 11)]),
    { ...node("program", 0, 10), isError: true },
  ]) {
    assert.throws(() => chunkSyntax(source, filePath, "typescript", root), /syntax tree/i);
  }

  const repeated = node("identifier", 0, 10);

  assert.throws(
    () => chunkSyntax(source, filePath, "typescript", node("program", 0, 10, [repeated, repeated])),
    /syntax tree/i,
  );
  const emoji = "😀x";

  assert.throws(
    () =>
      chunkSyntax(emoji, filePath, "typescript", node("program", 0, 3, [node("identifier", 1, 3)])),
    /syntax tree/i,
  );
});

test("handles exact maximum boundaries and text fallback overlap with forward progress", async () => {
  const source = "function f() { return '" + "x".repeat(38) + "'; }";
  const root = await parsed(source);
  const chunks = chunkSyntax(
    source,
    filePath,
    "typescript",
    root,
    config({ targetChunkSizeBytes: 16, maxChunkSizeBytes: 24, overlapBytes: 4 }),
  );

  assert.ok(chunks.every((chunk) => chunk.sizeBytes <= 24));
  assert.ok(chunks.some((chunk) => chunk.sizeBytes === 20));
  assert.ok(chunks.some((chunk) => chunk.symbolName === "f"));
  assert.ok(chunks.length > 2);
  coverage(chunks, source, 24, 4);
  const exact = "function f() {}";

  assert.equal(
    chunkSyntax(
      exact,
      filePath,
      "typescript",
      await parsed(exact),
      config({
        targetChunkSizeBytes: 8,
        maxChunkSizeBytes: size(exact),
      }),
    ).length,
    1,
  );
  const ascii = "a".repeat(41);
  const exactChunks = chunkSyntax(
    ascii,
    filePath,
    "text",
    node("program", 0, ascii.length),
    config({
      targetChunkSizeBytes: 8,
      maxChunkSizeBytes: 8,
    }),
  );

  assert.deepEqual(
    exactChunks.map((chunk) => chunk.sizeBytes),
    [8, 8, 8, 8, 8, 1],
  );
  coverage(exactChunks, ascii, 8);
});

test("uses synthetic syntax boundaries and preserves wrappers, nested names and text-only fallback", () => {
  const source = "class A { method() { abcdefghijklmnopqrstuvwx; } }";
  const methodStart = source.indexOf("method");
  const methodEnd = source.indexOf(" } }") + 2;
  const statementStart = source.indexOf("abc");
  const statementEnd = source.indexOf(";") + 1;
  const method = node(
    "method_definition",
    methodStart,
    methodEnd,
    [
      node("statement_block", source.indexOf("{ abc"), methodEnd, [
        node("expression_statement", statementStart, statementEnd),
      ]),
    ],
    "method",
  );
  const body = node("class_body", source.indexOf("{"), source.length, [method]);
  const root = node("program", 0, source.length, [
    node("class_declaration", 0, source.length, [body], "A"),
  ]);
  const chunks = chunkSyntax(
    source,
    filePath,
    "typescript",
    root,
    config({
      targetChunkSizeBytes: 12,
      maxChunkSizeBytes: 16,
      overlapBytes: 3,
    }),
  );

  assert.ok(chunks.some((chunk) => chunk.symbolName === "A.method"));
  coverage(chunks, source, 16, 3);
});

test("does not mutate input tree or configuration and produces deterministic output", async () => {
  const source = "function f() { return 1; }\nfunction g() {}";
  const root = await parsed(source);
  const original = JSON.stringify(root);
  const options = Object.freeze(config({ maxChunkSizeBytes: 100 }));
  const first = chunkSyntax(source, filePath, "typescript", root, options);

  assert.deepEqual(first, chunkSyntax(source, filePath, "typescript", root, options));
  assert.equal(JSON.stringify(root), original);
  assert.deepEqual(options, config({ maxChunkSizeBytes: 100 }));
});

test("keeps CRLF atomic when oversized whitespace crosses the maximum boundary", () => {
  const source = "a   \r\n\r\n\r\n\r\nb";
  const root = node("program", 0, source.length, [
    node("identifier", 0, 1),
    node("identifier", source.length - 1, source.length),
  ]);
  const chunks = chunkSyntax(
    source,
    filePath,
    "text",
    root,
    config({ targetChunkSizeBytes: 4, maxChunkSizeBytes: 4 }),
  );

  assert.equal(chunks.map((chunk) => chunk.content).join(""), source);
  assert.ok(chunks.some((chunk) => chunk.content === "\r\n\r\n"));
  assert.ok(
    chunks.every((chunk) => !chunk.content.endsWith("\r") && !chunk.content.startsWith("\n")),
  );
  coverage(chunks, source, 4);
  checkLines(chunks, source);
});

test("qualifies nested functions with identical names without duplicating wrapper qualification", async () => {
  const source =
    "export function same() {\n  function same() { return 1; }\n  return same();\n}\nconst assigned = () => { function assigned() { return 2; } return assigned(); };";
  const root = await parsed(source);
  const chunks = chunkSyntax(
    source,
    filePath,
    "typescript",
    root,
    config({ targetChunkSizeBytes: 20, maxChunkSizeBytes: 35 }),
  );

  assert.ok(
    chunks.some(
      (chunk) => chunk.symbolName === "same" && chunk.content.includes("export function same"),
    ),
  );
  assert.ok(
    chunks.some(
      (chunk) => chunk.symbolName === "same.same" && chunk.content.includes("function same"),
    ),
  );
  assert.ok(
    chunks.some(
      (chunk) =>
        chunk.symbolName === "assigned.assigned" && chunk.content.includes("function assigned"),
    ),
  );
  assert.ok(chunks.every((chunk) => !chunk.symbolName?.includes("same.same.same")));
  coverage(chunks, source, 35);
});

test("wrapper merging never combines independent class methods or misattributes nested declarations", async () => {
  const source =
    "class Service {\n  first() { const a = 1; return a; }\n  second() { function nested() { return 2; } return nested(); }\n  third() { return 3; }\n}";
  const root = await parsed(source);
  const chunks = chunkSyntax(
    source,
    filePath,
    "typescript",
    root,
    config({ targetChunkSizeBytes: 25, maxChunkSizeBytes: 40 }),
  );

  assert.ok(
    chunks.some(
      (chunk) => chunk.symbolName === "Service" && chunk.content.includes("class Service"),
    ),
  );
  assert.ok(
    chunks.some(
      (chunk) => chunk.symbolName === "Service.first" && chunk.content.includes("first()"),
    ),
  );
  assert.ok(
    chunks.some(
      (chunk) => chunk.symbolName === "Service.second" && chunk.content.includes("second()"),
    ),
  );
  assert.ok(
    chunks.some(
      (chunk) =>
        chunk.symbolName === "Service.second.nested" && chunk.content.includes("function nested"),
    ),
  );
  assert.ok(
    chunks.some(
      (chunk) => chunk.symbolName === "Service.third" && chunk.content.includes("third()"),
    ),
  );
  assert.ok(
    chunks.every(
      (chunk) => !chunk.content.includes("first()") || !chunk.content.includes("second()"),
    ),
  );
  assert.ok(
    chunks.every(
      (chunk) => !chunk.content.includes("second()") || !chunk.content.includes("third()"),
    ),
  );
  coverage(chunks, source, 40);
});

test("trailing comments remain separate from the next declaration and following documentation still associates", async () => {
  const source =
    "const a = 1; // trailing\nfunction b() {}\nconst c = 2; // another trailing\n// docs\nfunction d() {}";
  const root = await parsed(source);
  const chunks = chunkSyntax(
    source,
    filePath,
    "typescript",
    root,
    config({ maxChunkSizeBytes: 100 }),
  );

  assert.ok(
    chunks.some((chunk) => chunk.content.includes("// trailing") && chunk.symbolName === undefined),
  );
  assert.ok(
    chunks.some(
      (chunk) => chunk.content.includes("// another trailing") && chunk.symbolName === undefined,
    ),
  );
  assert.ok(chunks.some((chunk) => chunk.symbolName === "d" && chunk.content.includes("// docs")));
  assert.ok(
    chunks.every((chunk) => chunk.symbolName !== "b" || !chunk.content.includes("// trailing")),
  );
  assert.ok(
    chunks.every(
      (chunk) => chunk.symbolName !== "d" || !chunk.content.includes("// another trailing"),
    ),
  );
  coverage(chunks, source, 100);
});

test("text range extraction preserves public chunks and exact repeated-source offsets", () => {
  const source = "same\r\nsame\r\n🌍same\r\nsame";
  const options = config({ targetChunkSizeBytes: 6, maxChunkSizeBytes: 8, overlapBytes: 2 });
  const ranges = chunkTextRanges(source, filePath, "typescript", options);
  const chunks = ranges.map((range) => range.chunk);

  assert.deepEqual(
    chunks.map((chunk) => chunk.content),
    ["same\r\n", "\r\nsame\r\n", "\r\n🌍sa", "me\r\nsame"],
  );
  assert.deepEqual(chunks, chunkText(source, filePath, "typescript", options));
  for (const range of ranges) {
    assert.equal(source.slice(range.start, range.end), range.chunk.content);
    assert.equal(size(range.chunk.content), range.chunk.sizeBytes);
  }

  assert.deepEqual(
    ranges.map(({ start, end }) => [start, end]),
    [
      [0, 6],
      [4, 12],
      [10, 16],
      [16, 24],
    ],
  );
  assert.deepEqual(
    chunks.map((chunk) => chunk.chunkIndex),
    [0, 1, 2, 3],
  );
});

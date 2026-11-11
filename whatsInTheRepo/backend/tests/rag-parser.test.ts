import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

import { Language, Parser } from "web-tree-sitter";
import * as TreeSitter from "web-tree-sitter";

import { getParserLanguage, parseSource } from "../src/services/rag";
import { createParserService, grammarAsset } from "../src/services/rag/chunking/parser";

import type { ParseSourceResult, ParserLanguage, SyntaxNode } from "../src/services/rag";

function success(result: ParseSourceResult): Extract<ParseSourceResult, { ok: true }> {
  assert.ok(result.ok);

  return result;
}

function nodes(root: SyntaxNode): SyntaxNode[] {
  return [root, ...root.children.flatMap(nodes)];
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });

  return { promise, resolve };
}

async function realRuntime(): Promise<void> {
  const options: Partial<EmscriptenModule> = {
    locateFile: (filename) =>
      filename === "tree-sitter.wasm"
        ? require.resolve("web-tree-sitter/tree-sitter.wasm")
        : filename,
  };

  await Parser.init(options as EmscriptenModule);
}

test("selects supported languages case-insensitively and reports unsupported paths explicitly", async () => {
  for (const extension of [".js", ".jsx", ".mjs", ".cjs", ".JS", ".JsX"]) {
    assert.equal(getParserLanguage(`src/file${extension}`), "javascript");
  }

  assert.equal(getParserLanguage("src/file.TS"), "typescript");
  assert.equal(getParserLanguage("src\\file.TsX"), "tsx");
  assert.equal(getParserLanguage(".js"), "javascript");
  assert.equal(getParserLanguage("src/.ts"), "typescript");
  for (const filePath of ["file.py", "file", "file.ts.bak"]) {
    assert.equal(getParserLanguage(filePath), undefined);
    assert.deepEqual(await parseSource("sensitive source", filePath), {
      ok: false,
      reason: "unsupported_language",
      message: "Unsupported parser language for this file path.",
    });
  }
});

test("runtime and pinned grammar ABIs are compatible", async () => {
  await realRuntime();
  assert.equal(TreeSitter.MIN_COMPATIBLE_VERSION, 13);
  assert.equal(TreeSitter.LANGUAGE_VERSION, 15);
  for (const [language, abi] of [
    ["javascript", 15],
    ["typescript", 14],
    ["tsx", 14],
  ] as const) {
    const grammar = await Language.load(grammarAsset(language));

    assert.equal(grammar.abiVersion, abi);
    assert.ok(grammar.abiVersion >= TreeSitter.MIN_COMPATIBLE_VERSION);
    assert.ok(grammar.abiVersion <= TreeSitter.LANGUAGE_VERSION);
  }
});

test("parses real JavaScript and JSX and recognizes functions, classes and methods", async () => {
  const source = "function greet() {}\\nclass Widget { render() { return <div />; } }".replace(
    "\\n",
    "\n",
  );
  const result = success(await parseSource(source, "component.JSX"));

  assert.equal(result.language, "javascript");
  assert.equal(result.hasError, false);
  assert.deepEqual(result.syntaxErrors, []);
  const found = nodes(result.rootNode);

  assert.ok(found.some((node) => node.type === "function_declaration" && node.name === "greet"));
  assert.ok(found.some((node) => node.type === "class_declaration" && node.name === "Widget"));
  assert.ok(found.some((node) => node.type === "method_definition" && node.name === "render"));
  assert.ok(found.some((node) => node.type === "jsx_self_closing_element"));
});

test("parses real TypeScript and TSX grammars and recognizes their syntax", async () => {
  const typescript = success(
    await parseSource(
      "interface User { name: string }\\nclass Service { run(value: number): number { return value; } }".replace(
        "\\n",
        "\n",
      ),
      "file.ts",
    ),
  );

  assert.equal(typescript.language, "typescript");
  assert.equal(typescript.hasError, false);
  assert.ok(
    nodes(typescript.rootNode).some(
      (node) => node.type === "interface_declaration" && node.name === "User",
    ),
  );
  assert.ok(
    nodes(typescript.rootNode).some(
      (node) => node.type === "method_definition" && node.name === "run",
    ),
  );

  const tsx = success(
    await parseSource("const View = (name: string) => <div>{name}</div>;", "file.tsx"),
  );

  assert.equal(tsx.language, "tsx");
  assert.equal(tsx.hasError, false);
  assert.ok(nodes(tsx.rootNode).some((node) => node.type === "jsx_element"));
});

test("reports real syntax errors and missing nodes while keeping the parsed tree", async () => {
  const invalid = success(await parseSource("const value = ;", "file.ts"));

  assert.equal(invalid.hasError, true);
  assert.equal(invalid.rootNode.hasError, true);
  assert.ok(invalid.syntaxErrors.some((issue) => issue.kind === "error" && issue.type === "ERROR"));
  assert.ok(nodes(invalid.rootNode).some((node) => node.isError));

  const missing = success(await parseSource("function foo() { return 1;", "file.js"));

  assert.equal(missing.hasError, true);
  assert.deepEqual(missing.syntaxErrors, [
    {
      kind: "missing",
      type: "}",
      startIndex: 26,
      endIndex: 26,
      startPosition: { row: 0, column: 26 },
      endPosition: { row: 0, column: 26 },
    },
  ]);
  assert.ok(nodes(missing.rootNode).some((node) => node.isMissing));
});

test("parses empty source successfully and returns a detached empty root", async () => {
  const result = success(await parseSource("", "empty.js"));

  assert.equal(result.rootNode.type, "program");
  assert.equal(result.rootNode.startIndex, 0);
  assert.equal(result.rootNode.endIndex, 0);
  assert.deepEqual(result.rootNode.children, []);
  assert.equal(result.hasError, false);
  assert.deepEqual(result.syntaxErrors, []);
});

test("uses UTF-16 code-unit offsets and columns that slice JavaScript strings correctly", async () => {
  const source = 'const prefix = "😀é"; function target() {}\nconst next = 1;';
  const result = success(await parseSource(source, "unicode.js"));
  const target = nodes(result.rootNode).find((node) => node.type === "function_declaration");

  assert.ok(target);
  assert.equal(target.startIndex, source.indexOf("function target"));
  assert.equal(target.endIndex, source.indexOf("}") + 1);
  assert.equal(source.slice(target.startIndex, target.endIndex), "function target() {}");
  assert.equal(target.startPosition.column, source.indexOf("function target"));
  assert.notEqual(target.startIndex, Buffer.byteLength(source.slice(0, target.startIndex)));
  assert.equal(result.rootNode.endIndex, source.length);
  assert.notEqual(result.rootNode.endIndex, Buffer.byteLength(source));
  const next = nodes(result.rootNode).find(
    (node) => node.type === "identifier" && node.startPosition.row === 1,
  );

  assert.ok(next);
  assert.equal(source.slice(next.startIndex, next.endIndex), "next");
});

test("initializes lazily and caches runtime and each grammar across concurrent requests", async () => {
  let runtimeCalls = 0;
  let parsers = 0;
  const grammarCalls: ParserLanguage[] = [];
  const gate = deferred<void>();
  const service = createParserService({
    initializeRuntime: async () => {
      runtimeCalls++;
      await gate.promise;
      await realRuntime();
    },
    loadGrammar: async (language) => {
      grammarCalls.push(language);

      return Language.load(grammarAsset(language));
    },
    createParser: () => {
      parsers++;

      return new Parser();
    },
  });
  const requests = [
    service.parseSource("const a = 1;", "a.js"),
    service.parseSource("const b = 2;", "b.jsx"),
    service.parseSource("const c: number = 3;", "c.ts"),
  ];

  await Promise.resolve();
  assert.equal(runtimeCalls, 1);
  gate.resolve();
  for (const result of await Promise.all(requests)) {
    assert.ok(result.ok);
  }

  assert.equal(runtimeCalls, 1);
  assert.deepEqual(grammarCalls.sort(), ["javascript", "typescript"]);
  assert.equal(parsers, 3);
  assert.ok((await service.parseSource("const d = 4;", "d.mjs")).ok);
  assert.ok((await service.parseSource("const e = <div />;", "e.tsx")).ok);
  assert.deepEqual(grammarCalls.sort(), ["javascript", "tsx", "typescript"]);
  assert.equal(parsers, 5);
});

test("runtime and grammar initialization failures retry without caching rejected promises", async () => {
  let runtimeCalls = 0;
  let grammarCalls = 0;
  const service = createParserService({
    initializeRuntime: async () => {
      runtimeCalls++;
      if (runtimeCalls === 1) {
        throw new Error("sensitive runtime failure");
      }

      await realRuntime();
    },
    loadGrammar: async (language) => {
      grammarCalls++;
      if (grammarCalls === 1) {
        throw new Error("sensitive grammar failure");
      }

      return Language.load(grammarAsset(language));
    },
  });

  assert.deepEqual(await service.parseSource("sensitive source", "a.js"), {
    ok: false,
    reason: "initialization_failed",
    message: "Unable to initialize the syntax parser runtime.",
  });
  assert.deepEqual(await service.parseSource("sensitive source", "a.js"), {
    ok: false,
    reason: "grammar_load_failed",
    message: "Unable to load the syntax parser grammar.",
  });
  assert.ok((await service.parseSource("const value = 1;", "a.js")).ok);
  assert.ok((await service.parseSource("const other = 2;", "b.js")).ok);
  assert.equal(runtimeCalls, 2);
  assert.equal(grammarCalls, 2);
});

test("unsupported paths do not initialize runtime or load grammars", async () => {
  let calls = 0;
  const service = createParserService({
    initializeRuntime: async () => {
      calls++;
    },
    loadGrammar: async () => {
      calls++;
      throw new Error("not expected");
    },
  });

  assert.equal((await service.parseSource("", "file.py")).ok, false);
  assert.equal(calls, 0);
});

test("parser creation and grammar assignment failures are distinct and cleanup is attempted", async () => {
  await realRuntime();
  let deleted = 0;
  let loads = 0;
  const service = createParserService({
    loadGrammar: async (language) => {
      loads++;

      return Language.load(grammarAsset(language));
    },
    createParser: () => {
      const parser = new Parser();
      const originalDelete = parser.delete.bind(parser);

      parser.delete = () => {
        deleted++;
        originalDelete();
      };
      if (loads === 1) {
        parser.setLanguage = () => {
          throw new Error("sensitive assignment failure");
        };
      }

      return parser;
    },
  });

  assert.deepEqual(await service.parseSource("sensitive source", "a.js"), {
    ok: false,
    reason: "grammar_load_failed",
    message: "Unable to load the syntax parser grammar.",
  });
  assert.equal(deleted, 1);
  assert.ok((await service.parseSource("const value = 1;", "a.js")).ok);
  assert.equal(loads, 2);
  assert.equal(deleted, 2);

  const creationFailure = createParserService({
    createParser: () => {
      throw new Error("sensitive");
    },
  });

  assert.deepEqual(await creationFailure.parseSource("sensitive source", "a.js"), {
    ok: false,
    reason: "initialization_failed",
    message: "Unable to initialize the syntax parser runtime.",
  });
});

test("deletes parser and tree on success, parse exceptions and null parse results", async () => {
  await realRuntime();
  for (const mode of ["success", "throw", "null", "snapshot"] as const) {
    let parserDeletes = 0;
    let treeDeletes = 0;
    const service = createParserService({
      createParser: () => {
        const parser = new Parser();
        const originalParse = parser.parse.bind(parser);
        const originalDelete = parser.delete.bind(parser);

        parser.delete = () => {
          parserDeletes++;
          originalDelete();
        };
        parser.parse = (...args) => {
          if (mode === "throw") {
            throw new Error("sensitive parse failure");
          }

          if (mode === "null") {
            return null;
          }

          const tree = originalParse(...args);

          if (tree) {
            const deleteTree = tree.delete.bind(tree);

            tree.delete = () => {
              treeDeletes++;
              deleteTree();
            };
            if (mode === "snapshot") {
              Object.defineProperty(tree, "rootNode", {
                get: () => {
                  throw new Error("sensitive");
                },
              });
            }
          }

          return tree;
        };

        return parser;
      },
    });
    const result = await service.parseSource("const value = 1;", "a.js");

    assert.equal(result.ok, mode === "success");
    assert.equal(parserDeletes, 1);
    assert.equal(treeDeletes, mode === "success" || mode === "snapshot" ? 1 : 0);
    if (!result.ok) {
      assert.equal(result.reason, "parsing_failed");
    }
  }
});

test("compiled backend resolves and loads the runtime and all grammar WASM assets", () => {
  const backend = process.cwd();
  const output = mkdtempSync(path.join(backend, ".rag-parser-build-"));

  try {
    const compile = spawnSync(
      process.execPath,
      [require.resolve("typescript/bin/tsc"), "--project", "tsconfig.json", "--outDir", output],
      { cwd: backend, encoding: "utf8" },
    );

    assert.equal(compile.status, 0, compile.stderr);
    const script = `
      const assert = require('node:assert/strict');
      const fs = require('node:fs');
      const { parseSource, getParserLanguage } = require(${JSON.stringify(path.join(output, "services/rag/chunking/parser.js"))});
      assert.equal(fs.existsSync(require.resolve('web-tree-sitter/tree-sitter.wasm')), true);
      assert.equal(fs.existsSync(require.resolve('tree-sitter-javascript/tree-sitter-javascript.wasm')), true);
      assert.equal(fs.existsSync(require.resolve('tree-sitter-typescript/tree-sitter-typescript.wasm')), true);
      assert.equal(fs.existsSync(require.resolve('tree-sitter-typescript/tree-sitter-tsx.wasm')), true);
      (async () => {
        for (const [path, source] of [['a.js', 'function f() {}'], ['a.ts', 'const n: number = 1;'], ['a.tsx', 'const x = <div />;']]) {
          const result = await parseSource(source, path);
          assert.equal(result.ok, true);
          assert.equal(result.language, getParserLanguage(path));
          assert.equal(result.hasError, false);
        }
        console.log('compiled WASM assets loaded');
      })().catch(() => { process.exitCode = 1; });
    `;
    const child = spawnSync(process.execPath, ["-e", script], { cwd: backend, encoding: "utf8" });

    assert.equal(child.status, 0, child.stderr);
    assert.equal(child.stdout.trim(), "compiled WASM assets loaded");
  } finally {
    if (existsSync(output)) {
      rmSync(output, { recursive: true, force: true });
    }
  }
});

import { Language, Parser } from "web-tree-sitter";

import type { Node as TreeNode, Tree } from "web-tree-sitter";
import type {
  ParseFailureReason,
  ParseSourceResult,
  ParserLanguage,
  SyntaxIssue,
  SyntaxNode,
} from "./types";

interface ParserDependencies {
  initializeRuntime: () => Promise<void>;
  loadGrammar: (language: ParserLanguage) => Promise<Language>;
  createParser: () => Parser;
}

const failureMessages: Record<ParseFailureReason, string> = {
  unsupported_language: "Unsupported parser language for this file path.",
  initialization_failed: "Unable to initialize the syntax parser runtime.",
  grammar_load_failed: "Unable to load the syntax parser grammar.",
  parsing_failed: "Unable to parse source content.",
};

const defaultDependencies: ParserDependencies = {
  initializeRuntime: () => {
    const options: Partial<EmscriptenModule> = {
      locateFile: (filename) =>
        filename === "tree-sitter.wasm"
          ? require.resolve("web-tree-sitter/tree-sitter.wasm")
          : filename,
    };

    // The binding accepts partial options, although its declaration requires the full module.
    return Parser.init(options as EmscriptenModule);
  },
  loadGrammar: (language) => Language.load(grammarAsset(language)),
  createParser: () => new Parser(),
};

export function getParserLanguage(filePath: string): ParserLanguage | undefined {
  const filename = filePath.slice(
    Math.max(filePath.lastIndexOf("/"), filePath.lastIndexOf("\\")) + 1,
  );
  const dot = filename.lastIndexOf(".");

  if (dot < 0) {
    return undefined;
  }

  switch (filename.slice(dot).toLowerCase()) {
    case ".js":
    case ".jsx":
    case ".mjs":
    case ".cjs":
      return "javascript";
    case ".ts":
      return "typescript";
    case ".tsx":
      return "tsx";
    default:
      return undefined;
  }
}

export function grammarAsset(language: ParserLanguage): string {
  switch (language) {
    case "javascript":
      return require.resolve("tree-sitter-javascript/tree-sitter-javascript.wasm");
    case "typescript":
      return require.resolve("tree-sitter-typescript/tree-sitter-typescript.wasm");
    case "tsx":
      return require.resolve("tree-sitter-typescript/tree-sitter-tsx.wasm");
  }
}

/** Internal factory allows isolated lifecycle tests without resetting global WebAssembly state. */
export function createParserService(overrides: Partial<ParserDependencies> = {}) {
  const dependencies = { ...defaultDependencies, ...overrides };
  let runtimePromise: Promise<void> | undefined;
  const grammarPromises = new Map<ParserLanguage, Promise<Language>>();

  function initializeRuntime(): Promise<void> {
    if (!runtimePromise) {
      const pending = Promise.resolve().then(dependencies.initializeRuntime);

      runtimePromise = pending;
      void pending.catch(() => {
        if (runtimePromise === pending) {
          runtimePromise = undefined;
        }
      });
    }

    return runtimePromise;
  }

  function loadGrammar(language: ParserLanguage): Promise<Language> {
    const cached = grammarPromises.get(language);

    if (cached) {
      return cached;
    }

    const pending = Promise.resolve().then(() => dependencies.loadGrammar(language));

    grammarPromises.set(language, pending);
    void pending.catch(() => {
      if (grammarPromises.get(language) === pending) {
        grammarPromises.delete(language);
      }
    });

    return pending;
  }

  async function parseSource(source: string, filePath: string): Promise<ParseSourceResult> {
    const language = getParserLanguage(filePath);

    if (!language) {
      return failure("unsupported_language");
    }

    try {
      await initializeRuntime();
    } catch {
      return failure("initialization_failed");
    }

    let grammar: Language;
    let grammarPromise: Promise<Language>;

    try {
      grammarPromise = loadGrammar(language);
      grammar = await grammarPromise;
    } catch {
      return failure("grammar_load_failed");
    }

    let parser: Parser;

    try {
      parser = dependencies.createParser();
    } catch {
      return failure("initialization_failed");
    }

    let tree: Tree | undefined;
    let result: ParseSourceResult | undefined;

    try {
      try {
        parser.setLanguage(grammar);
      } catch {
        if (grammarPromises.get(language) === grammarPromise) {
          grammarPromises.delete(language);
        }

        return failure("grammar_load_failed");
      }

      const parsed = parser.parse(source);

      if (!parsed) {
        result = failure("parsing_failed");
      } else {
        tree = parsed;
        const snapshot = snapshotTree(tree.rootNode);

        result = {
          ok: true,
          language,
          rootNode: snapshot.rootNode,
          hasError: snapshot.rootNode.hasError,
          syntaxErrors: snapshot.syntaxErrors,
        };
      }
    } catch {
      result = failure("parsing_failed");
    } finally {
      if (!dispose(parser, tree) && result?.ok) {
        result = failure("parsing_failed");
      }
    }

    return result ?? failure("parsing_failed");
  }

  return { parseSource };
}

const parserService = createParserService();

export function parseSource(source: string, filePath: string): Promise<ParseSourceResult> {
  return parserService.parseSource(source, filePath);
}

function failure(reason: ParseFailureReason): ParseSourceResult {
  return { ok: false, reason, message: failureMessages[reason] };
}

function snapshotTree(root: TreeNode): { rootNode: SyntaxNode; syntaxErrors: SyntaxIssue[] } {
  const rootNode = snapshotNode(root);
  const syntaxErrors: SyntaxIssue[] = [];
  const pending = [{ node: root, snapshot: rootNode }];

  while (pending.length > 0) {
    const current = pending.pop();

    if (!current) {
      break;
    }

    const { node, snapshot } = current;

    if (node.isError || node.isMissing) {
      syntaxErrors.push({
        kind: node.isMissing ? "missing" : "error",
        type: node.type,
        startIndex: snapshot.startIndex,
        endIndex: snapshot.endIndex,
        startPosition: snapshot.startPosition,
        endPosition: snapshot.endPosition,
      });
    }

    const children = node.children
      .filter((child): child is TreeNode => child !== null)
      .map((child) => ({ node: child, snapshot: snapshotNode(child) }));

    for (const child of children) {
      snapshot.children.push(child.snapshot);
    }

    for (let index = children.length - 1; index >= 0; index--) {
      pending.push(children[index]);
    }
  }

  return { rootNode, syntaxErrors };
}

function snapshotNode(node: TreeNode): SyntaxNode {
  const name = node.childForFieldName("name")?.text;

  // The 0.25.10 string input uses UTF-16 offsets despite upstream byte wording.
  return {
    type: node.type,
    ...(name === undefined ? {} : { name }),
    isNamed: node.isNamed,
    isMissing: node.isMissing,
    isError: node.isError,
    hasError: node.hasError,
    startIndex: node.startIndex,
    endIndex: node.endIndex,
    startPosition: { row: node.startPosition.row, column: node.startPosition.column },
    endPosition: { row: node.endPosition.row, column: node.endPosition.column },
    children: [],
  };
}

function dispose(parser: Parser, tree?: Tree): boolean {
  let success = true;

  try {
    tree?.delete();
  } catch {
    success = false;
  }

  try {
    parser.delete();
  } catch {
    success = false;
  }

  return success;
}

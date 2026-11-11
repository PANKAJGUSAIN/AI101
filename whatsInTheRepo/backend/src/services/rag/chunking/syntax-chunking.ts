import { Buffer } from "node:buffer";

import { chunkTextRanges, validateChunkingConfig } from "./text-chunking";

import { DEFAULT_CHUNKING_CONFIG } from "./constants";

import type { ChunkingConfig, CodeChunk, SyntaxNode } from "./types";

interface SymbolInfo {
  name?: string;
  type: string;
  owner: SyntaxNode;
}

interface Range {
  start: number;
  end: number;
  symbol?: SymbolInfo;
  wrapper?: boolean;
  groupable?: boolean;
  neutral?: boolean;
  locked?: boolean;
}

interface Source {
  content: string;
  byteOffsets: number[];
  lineStarts: number[];
  lineContentStarts: number[];
}

const functionTypes = new Set([
  "function_declaration",
  "generator_function_declaration",
  "function_expression",
  "generator_function",
  "arrow_function",
]);
const classTypes = new Set(["class_declaration", "class"]);
const typeNames: Record<string, string> = {
  interface_declaration: "interface",
  type_alias_declaration: "type_alias",
  enum_declaration: "enum",
};
const methodTypes = new Set(["method_definition", "method_signature"]);
const fieldTypes = new Set(["field_definition", "public_field_definition"]);
const declarationTypes = new Set(["lexical_declaration", "variable_declaration"]);
const bodyTypes = new Set([
  "statement_block",
  "class_body",
  "interface_body",
  "enum_body",
  "object",
  "object_type",
  "switch_body",
]);
const statementContainers = new Set([
  "if_statement",
  "for_statement",
  "for_in_statement",
  "while_statement",
  "do_statement",
  "switch_statement",
  "try_statement",
  "catch_clause",
  "finally_clause",
  "else_clause",
]);

export function chunkSyntax(
  content: string,
  filePath: string,
  language: string,
  rootNode: SyntaxNode,
  config: ChunkingConfig = DEFAULT_CHUNKING_CONFIG,
): CodeChunk[] {
  validateChunkingConfig(config);
  validateTree(rootNode, content);
  if (content.trim().length === 0) {
    return [];
  }

  const source = indexSource(content);
  const ranges = partition(rootNode, 0, content.length, undefined, 0, source, config);

  return ranges.map((range, chunkIndex) => {
    const text = content.slice(range.start, range.end);
    const chunk: CodeChunk = {
      filePath,
      language,
      content: text,
      chunkIndex,
      startLine: lineAt(source.lineStarts, range.start),
      endLine: lineAt(source.lineStarts, range.end - 1),
      sizeBytes: Buffer.byteLength(text, "utf8"),
    };

    if (range.symbol?.name !== undefined) {
      chunk.symbolName = range.symbol.name;
    }

    if (range.symbol?.type !== undefined) {
      chunk.symbolType = range.symbol.type;
    }

    return chunk;
  });
}

function validateTree(root: SyntaxNode, content: string): void {
  if (!root || typeof root !== "object") {
    throw new Error("Invalid syntax tree: root node is required.");
  }

  const pending = [root];
  const seen = new Set<SyntaxNode>();

  while (pending.length > 0) {
    const node = pending.pop();

    if (
      !node ||
      typeof node !== "object" ||
      typeof node.type !== "string" ||
      node.type.length === 0 ||
      !Array.isArray(node.children) ||
      !Number.isSafeInteger(node.startIndex) ||
      !Number.isSafeInteger(node.endIndex) ||
      node.startIndex < 0 ||
      node.endIndex < node.startIndex ||
      node.endIndex > content.length ||
      !isBoundary(content, node.startIndex) ||
      !isBoundary(content, node.endIndex) ||
      (node.name !== undefined && typeof node.name !== "string")
    ) {
      throw new Error("Invalid syntax tree: node source range is inconsistent.");
    }

    if (seen.has(node)) {
      throw new Error("Invalid syntax tree: repeated node.");
    }

    seen.add(node);
    if (node.isError || node.isMissing || node.hasError) {
      throw new Error("Invalid syntax tree: syntax errors are not supported.");
    }

    let previous = node.startIndex;

    for (const child of node.children) {
      if (
        !child ||
        typeof child !== "object" ||
        !Number.isSafeInteger(child.startIndex) ||
        !Number.isSafeInteger(child.endIndex) ||
        child.startIndex < previous ||
        child.startIndex < node.startIndex ||
        child.endIndex > node.endIndex
      ) {
        throw new Error(
          "Invalid syntax tree: children have overlapping or out-of-bounds source ranges.",
        );
      }

      previous = child.endIndex;
      pending.push(child);
    }
  }

  if (
    content.slice(0, root.startIndex).trim() !== "" ||
    content.slice(root.endIndex).trim() !== "" ||
    (root.startIndex === root.endIndex && content.trim() !== "")
  ) {
    throw new Error("Invalid syntax tree: root range does not cover source content.");
  }
}

function indexSource(content: string): Source {
  const byteOffsets = [0];
  const lineStarts = [0];
  const lineContentStarts = [Infinity];
  let position = 0;

  for (const point of content) {
    const bytes = Buffer.byteLength(point, "utf8");

    for (let index = 1; index < point.length; index++) {
      byteOffsets.push(0);
    }

    byteOffsets.push(bytes);
    if (!/\s/u.test(point) && lineContentStarts[lineContentStarts.length - 1] === Infinity) {
      lineContentStarts[lineContentStarts.length - 1] = position;
    }

    position += point.length;
    if (point === "\r" && content[position] === "\n") {
      continue;
    }

    if (point === "\r" || point === "\n") {
      lineStarts.push(position);
      lineContentStarts.push(Infinity);
    }
  }

  for (let index = 1; index < byteOffsets.length; index++) {
    byteOffsets[index] += byteOffsets[index - 1];
  }

  return { content, byteOffsets, lineStarts, lineContentStarts };
}

function byteSize(source: Source, start: number, end: number): number {
  // Prefixes are stored at UTF-16 boundaries, with continuation units represented by zero deltas.
  return source.byteOffsets[end] - source.byteOffsets[start];
}

function isBoundary(content: string, index: number): boolean {
  if (index === 0 || index === content.length) {
    return true;
  }

  const previous = content.charCodeAt(index - 1);
  const next = content.charCodeAt(index);

  return (
    !(previous >= 0xd800 && previous <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) &&
    !(previous === 13 && next === 10)
  );
}

function lineAt(lineStarts: number[], position: number): number {
  let low = 0;
  let high = lineStarts.length;

  while (low < high) {
    const middle = low + Math.floor((high - low) / 2);

    if (lineStarts[middle] <= position) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }

  return low;
}

function symbolFor(node: SyntaxNode, parent?: SymbolInfo): SymbolInfo | undefined {
  if (parent?.owner === node) {
    return parent;
  }

  if (node.type === "export_statement") {
    for (const child of node.children) {
      const symbol = symbolFor(child, parent);

      if (symbol) {
        return symbol;
      }
    }

    return undefined;
  }

  if (functionTypes.has(node.type)) {
    if (
      node.type === "arrow_function" ||
      node.type === "function_expression" ||
      node.type === "generator_function"
    ) {
      if (
        parent &&
        (parent.owner.type === "variable_declarator" || fieldTypes.has(parent.owner.type))
      ) {
        return parent;
      }

      return node.name
        ? { name: qualify(parent, node.name), type: "function", owner: node }
        : (parent ?? { type: "function", owner: node });
    }

    return node.name
      ? { name: qualify(parent, node.name), type: "function", owner: node }
      : (parent ?? { type: "function", owner: node });
  }

  if (classTypes.has(node.type)) {
    return node.name
      ? { name: qualify(parent, node.name), type: "class", owner: node }
      : (parent ?? { type: "class", owner: node });
  }

  if (methodTypes.has(node.type)) {
    const name = node.name && !node.name.startsWith("[") ? node.name : undefined;

    return name
      ? {
          name: qualify(parent, name),
          type: name === "constructor" ? "constructor" : "method",
          owner: node,
        }
      : undefined;
  }

  if (typeNames[node.type]) {
    return node.name
      ? { name: qualify(parent, node.name), type: typeNames[node.type], owner: node }
      : undefined;
  }

  if (node.type === "variable_declarator" || fieldTypes.has(node.type)) {
    if (node.name && node.children.some((child) => functionTypes.has(child.type))) {
      return {
        name: qualify(parent, node.name),
        type: fieldTypes.has(node.type) ? "method" : "function",
        owner: node,
      };
    }
  }

  if (declarationTypes.has(node.type)) {
    const declarators = node.children.filter((child) => child.type === "variable_declarator");

    if (declarators.length === 1) {
      const declaration = symbolFor(declarators[0], parent);

      if (declaration) {
        return declaration;
      }
    }
  }

  return undefined;
}

function qualify(parent: SymbolInfo | undefined, name: string): string {
  return parent?.name &&
    parent.type !== "interface" &&
    parent.type !== "type_alias" &&
    parent.type !== "enum"
    ? `${parent.name}.${name}`
    : name;
}

function associatedComments(children: SyntaxNode[], index: number, source: Source): number {
  if (index === 0) {
    return index;
  }

  const current = children[index];
  const candidate = children[index - 1];

  if (
    candidate.type !== "comment" ||
    trailingComment(source, candidate) ||
    !nearby(source.content, candidate.endIndex, current.startIndex)
  ) {
    return index;
  }

  let start = index - 1;

  while (
    start > 0 &&
    children[start - 1].type === "comment" &&
    !trailingComment(source, children[start - 1]) &&
    nearby(source.content, children[start - 1].endIndex, children[start].startIndex)
  ) {
    start--;
  }

  return start;
}

function trailingComment(source: Source, node: SyntaxNode): boolean {
  let low = 0;
  let high = source.lineStarts.length;

  while (low < high) {
    const middle = low + Math.floor((high - low) / 2);

    if (source.lineStarts[middle] <= node.startIndex) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }

  return source.lineContentStarts[low - 1] < node.startIndex;
}

function nearby(content: string, start: number, end: number): boolean {
  // Only adjacent lines (or the same line) associate; a blank line separates comments.
  return /^[ \t]*(?:(?:\r\n|\r|\n)[ \t]*)?$/.test(content.slice(start, end));
}

function partition(
  node: SyntaxNode,
  start: number,
  end: number,
  inherited: SymbolInfo | undefined,
  depth: number,
  source: Source,
  config: ChunkingConfig,
): Range[] {
  const own = symbolFor(node, inherited);
  const symbol = own ?? inherited;
  const children = node.children;

  if (start === end) {
    return [];
  }

  if (
    node.type !== "program" &&
    node.type !== "root" &&
    byteSize(source, start, end) <= config.maxChunkSizeBytes
  ) {
    return [{ start, end, ...(symbol ? { symbol } : {}) }];
  }

  if (depth >= 100 || !canSplit(node, children)) {
    return fallback(start, end, symbol, source, config);
  }

  const output: Range[] = [];
  let cursor = start;

  for (let index = 0; index < children.length; index++) {
    const child = children[index];

    if (child.startIndex > cursor) {
      output.push(...fallback(cursor, child.startIndex, undefined, source, config));
    }

    if (child.type === "comment") {
      let nextIndex = index + 1;

      while (
        nextIndex < children.length &&
        children[nextIndex].type === "comment" &&
        nearby(source.content, children[nextIndex - 1].endIndex, children[nextIndex].startIndex)
      ) {
        nextIndex++;
      }

      const next = children[nextIndex];

      if (
        next &&
        nextIndex > index &&
        !trailingComment(source, child) &&
        nearby(source.content, children[nextIndex - 1].endIndex, next.startIndex) &&
        isSymbolNode(next)
      ) {
        const groupStart = associatedComments(children, nextIndex, source);

        if (groupStart === index) {
          const commentStart = index;

          index = nextIndex - 1;
          const following = children[nextIndex];
          const commentEnd = following.endIndex;

          if (following && commentEnd <= end) {
            if (
              byteSize(source, children[commentStart].startIndex, commentEnd) <=
              config.maxChunkSizeBytes
            ) {
              const declarationSymbol = symbolFor(following, symbol);

              output.push({
                start: children[commentStart].startIndex,
                end: commentEnd,
                ...(declarationSymbol ? { symbol: declarationSymbol } : {}),
              });
            } else {
              const declarationSymbol = symbolFor(following, symbol);
              const comments = fallback(
                children[commentStart].startIndex,
                children[index].endIndex,
                declarationSymbol,
                source,
                config,
              );

              output.push(...comments.map((range) => ({ ...range, wrapper: true })));
              output.push(
                ...fallback(
                  children[index].endIndex,
                  following.startIndex,
                  undefined,
                  source,
                  config,
                ),
              );
              const declaration = walk(following, symbol, depth + 1, source, config);

              preserveHeader(
                declaration,
                following,
                children[commentStart].startIndex,
                source,
                config,
              );
              output.push(...declaration);
            }

            index++;
            cursor = commentEnd;
            continue;
          }
        }
      }

      if (
        nextIndex > index + 1 &&
        !trailingComment(source, child) &&
        (!next ||
          !isSymbolNode(next) ||
          !nearby(source.content, children[nextIndex - 1].endIndex, next.startIndex))
      ) {
        output.push(
          ...fallback(
            child.startIndex,
            children[nextIndex - 1].endIndex,
            undefined,
            source,
            config,
          ),
        );
        cursor = children[nextIndex - 1].endIndex;
        index = nextIndex - 1;
        continue;
      }
    }

    if (child.type === "comment") {
      output.push(...fallback(child.startIndex, child.endIndex, undefined, source, config));
    } else {
      output.push(...walk(child, symbol, depth + 1, source, config));
    }

    cursor = child.endIndex;
  }

  if (cursor < end) {
    output.push(...fallback(cursor, end, undefined, source, config));
  }

  if (node.type === "export_statement") {
    preserveHeader(output, node, node.startIndex, source, config);
  }

  return group(output, source, config);
}

function preserveHeader(
  ranges: Range[],
  node: SyntaxNode,
  start: number,
  source: Source,
  config: ChunkingConfig,
): void {
  const declaration =
    node.type === "export_statement" ? node.children.find((child) => isSymbolNode(child)) : node;

  if (!declaration) {
    return;
  }

  let target = declaration;

  if (declarationTypes.has(target.type)) {
    target = target.children.find((child) => child.type === "variable_declarator") ?? target;
  }

  if (target.type === "variable_declarator") {
    target = target.children.find((child) => functionTypes.has(child.type)) ?? target;
  }

  const body = target.children.find((child) => bodyTypes.has(child.type));
  const headerEnd = body ? body.startIndex + 1 : undefined;

  if (headerEnd === undefined || byteSize(source, start, headerEnd) > config.maxChunkSizeBytes) {
    return;
  }

  const rangeIndex = ranges.findIndex((range) => range.start < headerEnd && range.end > headerEnd);

  if (rangeIndex < 0) {
    return;
  }

  const range = ranges[rangeIndex];

  if (byteSize(source, start, range.end) <= config.maxChunkSizeBytes) {
    return;
  }

  ranges.splice(
    rangeIndex,
    1,
    { ...range, end: headerEnd, wrapper: true },
    { ...range, start: headerEnd },
  );
}

function walk(
  node: SyntaxNode,
  parent: SymbolInfo | undefined,
  depth: number,
  source: Source,
  config: ChunkingConfig,
): Range[] {
  if (node.startIndex === node.endIndex) {
    return [];
  }

  if (node.type === "program" || node.type === "root") {
    return partition(node, node.startIndex, node.endIndex, parent, depth, source, config);
  }

  if (node.type === "comment" || !node.isNamed) {
    if (byteSize(source, node.startIndex, node.endIndex) > config.maxChunkSizeBytes) {
      return fallback(node.startIndex, node.endIndex, undefined, source, config);
    }

    return [
      {
        start: node.startIndex,
        end: node.endIndex,
        ...(parent ? { symbol: parent, wrapper: true } : {}),
      },
    ];
  }

  const symbol = symbolFor(node, parent);

  if (byteSize(source, node.startIndex, node.endIndex) <= config.maxChunkSizeBytes) {
    const wrapper =
      !node.isNamed ||
      /^(identifier|type_identifier|property_identifier|formal_parameters|type_annotation|class_heritage|implements_clause|decorator)$/.test(
        node.type,
      );

    const range = { start: node.startIndex, end: node.endIndex };

    if (symbol) {
      return [{ ...range, symbol }];
    }

    if (!parent) {
      return [range];
    }

    return [{ ...range, symbol: parent, ...(wrapper ? { wrapper: true } : { groupable: true }) }];
  }

  if (canSplit(node, node.children)) {
    return partition(node, node.startIndex, node.endIndex, parent, depth, source, config);
  }

  return fallback(node.startIndex, node.endIndex, symbol ?? parent, source, config);
}

function isSymbolNode(node: SyntaxNode): boolean {
  if (node.type === "export_statement") {
    return node.children.some(isSymbolNode);
  }

  return (
    functionTypes.has(node.type) ||
    classTypes.has(node.type) ||
    Boolean(typeNames[node.type]) ||
    methodTypes.has(node.type) ||
    (fieldTypes.has(node.type) && node.children.some((child) => functionTypes.has(child.type))) ||
    (declarationTypes.has(node.type) && node.children.some(isSymbolNode)) ||
    (node.type === "variable_declarator" &&
      node.children.some((child) => functionTypes.has(child.type)))
  );
}

function canSplit(node: SyntaxNode, children: SyntaxNode[]): boolean {
  if (node.type === "program" || node.type === "root" || node.type === "export_statement") {
    return children.length > 0;
  }

  if (bodyTypes.has(node.type)) {
    return children.some((child) => child.isNamed);
  }

  if (
    functionTypes.has(node.type) ||
    classTypes.has(node.type) ||
    statementContainers.has(node.type) ||
    Boolean(typeNames[node.type])
  ) {
    return children.some((child) => bodyTypes.has(child.type));
  }

  if (methodTypes.has(node.type)) {
    return children.some((child) => child.type === "statement_block");
  }

  if (declarationTypes.has(node.type)) {
    return children.some(
      (child) =>
        child.type === "variable_declarator" &&
        child.children.some((value) => functionTypes.has(value.type)),
    );
  }

  if (node.type === "variable_declarator" || fieldTypes.has(node.type)) {
    return children.some((child) => functionTypes.has(child.type));
  }

  return false;
}

function fallback(
  start: number,
  end: number,
  symbol: SymbolInfo | undefined,
  source: Source,
  config: ChunkingConfig,
): Range[] {
  const neutral = source.content.slice(start, end).trim().length === 0;

  if (byteSize(source, start, end) <= config.maxChunkSizeBytes) {
    return [{ start, end, ...(symbol ? { symbol } : {}), ...(neutral ? { neutral: true } : {}) }];
  }

  if (neutral) {
    const ranges: Range[] = [];
    let cursor = start;

    while (cursor < end) {
      let boundary = cursor;

      while (boundary < end) {
        const next = nextPoint(source.content, boundary, end);

        if (byteSize(source, cursor, next) > config.maxChunkSizeBytes) {
          break;
        }

        boundary = next;
      }

      if (boundary === cursor) {
        throw new Error("Invalid syntax chunk: whitespace cannot fit in maximum size.");
      }

      ranges.push({
        start: cursor,
        end: boundary,
        ...(symbol ? { symbol, wrapper: true } : {}),
        neutral: true,
        locked: true,
      });
      cursor = boundary;
    }

    return ranges;
  }

  return chunkTextRanges(source.content.slice(start, end), "", "", config).map((range) => ({
    start: start + range.start,
    end: start + range.end,
    ...(symbol ? { symbol } : {}),
    locked: true,
  }));
}

function nextPoint(content: string, offset: number, end: number): number {
  if (content[offset] === "\r" && offset + 1 < end && content[offset + 1] === "\n") {
    return offset + 2;
  }

  const point = content.codePointAt(offset);

  return offset + (point !== undefined && point > 0xffff ? 2 : 1);
}

function group(ranges: Range[], source: Source, config: ChunkingConfig): Range[] {
  const result: Range[] = [];

  for (const range of ranges) {
    if (range.start === range.end) {
      continue;
    }

    const previous = result.at(-1);

    if (previous && previous.end === range.start && canMerge(previous, range, source, config)) {
      result[result.length - 1] = merge(previous, range);
    } else {
      result.push(range);
    }
  }

  return result;
}

function canMerge(first: Range, second: Range, source: Source, config: ChunkingConfig): boolean {
  if (first.locked && second.locked) {
    return false;
  }

  if (byteSize(source, first.start, second.end) > config.maxChunkSizeBytes) {
    return false;
  }

  if (first.symbol && second.symbol) {
    if (first.symbol.owner !== second.symbol.owner) {
      return false;
    }

    return first.wrapper || second.wrapper || first.groupable === true || second.groupable === true;
  }

  if (first.symbol || second.symbol) {
    const plain = first.symbol ? second : first;

    return (
      plain.wrapper === true ||
      plain.neutral === true ||
      source.content.slice(plain.start, plain.end).trim().length === 0
    );
  }

  return byteSize(source, first.start, second.end) <= config.targetChunkSizeBytes;
}

function merge(first: Range, second: Range): Range {
  const symbol = first.wrapper ? (second.symbol ?? first.symbol) : (first.symbol ?? second.symbol);

  return {
    start: first.start,
    end: second.end,
    ...(symbol ? { symbol } : {}),
    ...((first.wrapper && (second.wrapper || second.neutral)) ||
    (second.wrapper && (first.wrapper || first.neutral))
      ? { wrapper: true }
      : {}),
    ...(first.groupable || second.groupable ? { groupable: true } : {}),
    ...(first.neutral && second.neutral ? { neutral: true } : {}),
    ...(first.locked || second.locked ? { locked: true } : {}),
  };
}

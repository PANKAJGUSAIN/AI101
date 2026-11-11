import { Buffer } from "node:buffer";

import { DEFAULT_CHUNKING_CONFIG } from "./constants";

import type { ChunkingConfig, CodeChunk } from "./types";

interface SourceIndex {
  // Positions and byte prefixes are indexed by Unicode code-point boundaries.
  positions: number[];
  bytes: number[];
  lineStarts: number[];
  boundaries: number[][];
}

export interface TextChunkRange {
  start: number;
  end: number;
  chunk: CodeChunk;
}

export function chunkText(
  content: string,
  filePath: string,
  language: string,
  config: ChunkingConfig = DEFAULT_CHUNKING_CONFIG,
): CodeChunk[] {
  return chunkTextRanges(content, filePath, language, config).map((range) => range.chunk);
}

/** Internal range-aware variant so callers can translate offsets without substring searches. */
export function chunkTextRanges(
  content: string,
  filePath: string,
  language: string,
  config: ChunkingConfig,
): TextChunkRange[] {
  validateChunkingConfig(config);
  if (content.trim().length === 0) {
    return [];
  }

  const sizeBytes = Buffer.byteLength(content, "utf8");

  if (sizeBytes <= config.maxChunkSizeBytes) {
    let endLine = 1;

    for (const match of content.matchAll(/\r\n|\r|\n/g)) {
      if (match.index + match[0].length < content.length) {
        endLine++;
      }
    }

    return [
      {
        start: 0,
        end: content.length,
        chunk: {
          filePath,
          language,
          content,
          chunkIndex: 0,
          startLine: 1,
          endLine,
          sizeBytes,
        },
      },
    ];
  }

  const source = indexSource(content);
  const last = source.positions.length - 1;
  const chunks: TextChunkRange[] = [];
  let cursor = 0;
  let previousStart = 0;

  while (cursor < last) {
    const remainingBytes = source.bytes[last] - source.bytes[cursor];
    let start = cursor;

    if (chunks.length > 0 && config.overlapBytes > 0) {
      const nextPointBytes = source.bytes[cursor + 1] - source.bytes[cursor];
      // Reserve space for a new code point and, if possible, the entire final remainder.
      const limit = Math.min(
        config.overlapBytes,
        source.bytes[cursor] - source.bytes[previousStart],
        config.maxChunkSizeBytes - nextPointBytes,
        remainingBytes <= config.maxChunkSizeBytes
          ? config.maxChunkSizeBytes - remainingBytes
          : config.maxChunkSizeBytes,
      );

      start = overlapStart(source, previousStart, cursor, limit);
    }

    const maxEnd = lastFitting(source.bytes, start, config.maxChunkSizeBytes);
    // The target groups new source text; overlap is additionally bounded by the maximum.
    const targetEnd = Math.min(
      maxEnd,
      lastFitting(source.bytes, cursor, config.targetChunkSizeBytes),
    );
    const end = maxEnd === last ? last : splitAt(source, cursor, targetEnd, maxEnd);

    chunks.push({
      start: source.positions[start],
      end: source.positions[end],
      chunk: {
        filePath,
        language,
        content: content.slice(source.positions[start], source.positions[end]),
        chunkIndex: chunks.length,
        startLine: lineAt(source.lineStarts, start),
        endLine: lineAt(source.lineStarts, end - 1),
        sizeBytes: source.bytes[end] - source.bytes[start],
      },
    });
    previousStart = start;
    cursor = end;
  }

  return chunks;
}

export function validateChunkingConfig(config: ChunkingConfig): void {
  if (!config || typeof config !== "object") {
    throw new Error("Chunking configuration must be an object.");
  }

  for (const key of ["targetChunkSizeBytes", "maxChunkSizeBytes", "overlapBytes"] as const) {
    if (!Number.isSafeInteger(config[key])) {
      throw new Error(`${key} must be a safe integer.`);
    }
  }

  if (config.targetChunkSizeBytes < 4) {
    throw new Error("targetChunkSizeBytes must be at least 4.");
  }

  if (config.maxChunkSizeBytes < config.targetChunkSizeBytes) {
    throw new Error("maxChunkSizeBytes must be greater than or equal to targetChunkSizeBytes.");
  }

  if (config.overlapBytes < 0 || config.overlapBytes >= config.targetChunkSizeBytes) {
    throw new Error(
      "overlapBytes must be nonnegative and strictly smaller than targetChunkSizeBytes.",
    );
  }
}

function indexSource(content: string): SourceIndex {
  const source: SourceIndex = {
    positions: [0],
    bytes: [0],
    lineStarts: [0],
    boundaries: [[], [], []],
  };
  let position = 0;
  let previousWhitespace = false;
  let previousNewline = false;
  let nonWhitespaceSinceNewline = false;
  let skipLf = false;

  for (const character of content) {
    if (skipLf) {
      skipLf = false;
      continue;
    }

    const crlf = character === "\r" && content.charCodeAt(position + 1) === 10;
    const point = crlf ? "\r\n" : character;
    const newline = point === "\n" || point === "\r" || crlf;
    const whitespace = /\s/u.test(character);
    const token = source.positions.length;

    if (newline) {
      if (previousNewline && !nonWhitespaceSinceNewline) {
        source.boundaries[0].push(token);
      }

      source.boundaries[1].push(token);
      source.lineStarts.push(token);
      previousNewline = true;
      nonWhitespaceSinceNewline = false;
    } else if (!whitespace) {
      if (previousWhitespace) {
        source.boundaries[2].push(token - 1);
      }

      nonWhitespaceSinceNewline = true;
    }

    previousWhitespace = whitespace;
    position += point.length;
    source.positions.push(position);
    source.bytes.push(source.bytes[token - 1] + Buffer.byteLength(point, "utf8"));
    skipLf = crlf;
  }

  return source;
}

function splitAt(source: SourceIndex, cursor: number, targetEnd: number, maxEnd: number): number {
  let fallback: number | undefined;
  const minimum = Math.ceil((source.bytes[targetEnd] - source.bytes[cursor]) / 2);

  // Try progressively weaker separators; prefer a boundary near the target over a tiny fragment.
  for (const boundaries of source.boundaries) {
    const first = lowerBound(boundaries, cursor + 1);
    const last = upperBound(boundaries, maxEnd);

    if (first === last) {
      continue;
    }

    const target = upperBound(boundaries, targetEnd);

    if (target > first) {
      const candidate = boundaries[target - 1];

      if (source.bytes[candidate] - source.bytes[cursor] >= minimum) {
        return candidate;
      }

      fallback ??= candidate;
    }

    if (target < last) {
      const candidate = boundaries[target];

      if (source.bytes[candidate] - source.bytes[cursor] >= minimum) {
        return candidate;
      }

      fallback ??= candidate;
    }
  }

  return fallback ?? (targetEnd > cursor ? targetEnd : maxEnd);
}

function overlapStart(
  source: SourceIndex,
  previousStart: number,
  cursor: number,
  limit: number,
): number {
  if (limit <= 0) {
    return cursor;
  }

  const earliest = lowerBound(source.bytes, source.bytes[cursor] - limit);

  if (earliest >= cursor) {
    return cursor;
  }

  const minimum = Math.max(previousStart, earliest);

  for (const boundaries of source.boundaries) {
    const candidate = upperBound(boundaries, cursor - 1) - 1;

    if (candidate >= 0 && boundaries[candidate] >= minimum) {
      return boundaries[candidate];
    }
  }

  return minimum;
}

function lineAt(lineStarts: number[], token: number): number {
  return upperBound(lineStarts, token);
}

function lastFitting(bytes: number[], start: number, limit: number): number {
  return upperBound(bytes, bytes[start] + limit) - 1;
}

function lowerBound(values: number[], value: number): number {
  let low = 0;
  let high = values.length;

  while (low < high) {
    const middle = low + Math.floor((high - low) / 2);

    if (values[middle] < value) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }

  return low;
}

function upperBound(values: number[], value: number): number {
  let low = 0;
  let high = values.length;

  while (low < high) {
    const middle = low + Math.floor((high - low) / 2);

    if (values[middle] <= value) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }

  return low;
}

/** Chunk sizes and overlap are measured in UTF-8 bytes. */
export interface ChunkingConfig {
  targetChunkSizeBytes: number;
  maxChunkSizeBytes: number;
  overlapBytes: number;
}

export interface CodeChunk {
  filePath: string;
  language: string;
  /** Source text without embedding enrichment. */
  content: string;
  /** Zero-based within each file. */
  chunkIndex: number;
  /** One-based, inclusive line numbers. */
  startLine: number;
  endLine: number;
  /** UTF-8 byte size of content. */
  sizeBytes: number;
  /** Optional symbol metadata. */
  symbolName?: string;
  symbolType?: string;
}

export type ParserLanguage = "javascript" | "typescript" | "tsx";

export interface SyntaxPoint {
  row: number;
  column: number;
}

export interface SyntaxNode {
  type: string;
  name?: string;
  isNamed: boolean;
  isMissing: boolean;
  isError: boolean;
  hasError: boolean;
  /** UTF-16 code-unit offsets for JavaScript string slicing; end is exclusive. */
  startIndex: number;
  endIndex: number;
  /** Zero-based row and UTF-16 column for JavaScript strings. */
  startPosition: SyntaxPoint;
  endPosition: SyntaxPoint;
  children: SyntaxNode[];
}

export interface SyntaxIssue {
  kind: "error" | "missing";
  type: string;
  startIndex: number;
  endIndex: number;
  startPosition: SyntaxPoint;
  endPosition: SyntaxPoint;
}

export type ParseFailureReason =
  | "unsupported_language"
  | "initialization_failed"
  | "grammar_load_failed"
  | "parsing_failed";

export type ParseSourceResult =
  | {
      ok: true;
      language: ParserLanguage;
      rootNode: SyntaxNode;
      hasError: boolean;
      syntaxErrors: SyntaxIssue[];
    }
  | {
      ok: false;
      reason: ParseFailureReason;
      message: string;
    };

export type ChunkingFallbackReason =
  | ParseFailureReason
  | "syntax_errors"
  | "syntax_chunking_failed";

export type ChunkFileResult =
  | { strategy: "syntax"; chunks: CodeChunk[]; fallbackReason?: never }
  | { strategy: "text"; chunks: CodeChunk[]; fallbackReason?: ChunkingFallbackReason };

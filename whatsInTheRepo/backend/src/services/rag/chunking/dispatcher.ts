import { chunkText, validateChunkingConfig } from "./text-chunking";
import { getParserLanguage, parseSource } from "./parser";
import { chunkSyntax } from "./syntax-chunking";

import { DEFAULT_CHUNKING_CONFIG } from "./constants";

import type {
  ChunkFileResult,
  ChunkingConfig,
  ChunkingFallbackReason,
  ParseSourceResult,
} from "./types";

interface DispatcherDependencies {
  parse: typeof parseSource;
  syntax: typeof chunkSyntax;
  text: typeof chunkText;
}

const dependencies: DispatcherDependencies = {
  parse: parseSource,
  syntax: chunkSyntax,
  text: chunkText,
};

export function createChunkDispatcher(overrides: Partial<DispatcherDependencies> = {}) {
  const implementation = { ...dependencies, ...overrides };

  return async function chunkFile(
    content: string,
    filePath: string,
    language: string,
    config: ChunkingConfig = DEFAULT_CHUNKING_CONFIG,
  ): Promise<ChunkFileResult> {
    validateChunkingConfig(config);
    if (content.trim().length === 0) {
      return { strategy: "text", chunks: [] };
    }

    if (!getParserLanguage(filePath)) {
      return textFallback(content, filePath, language, config, "unsupported_language");
    }

    let parsed: ParseSourceResult;

    try {
      parsed = await implementation.parse(content, filePath);
    } catch {
      return textFallback(content, filePath, language, config, "parsing_failed");
    }

    if (!parsed.ok) {
      return textFallback(content, filePath, language, config, parsed.reason);
    }

    if (parsed.hasError) {
      return textFallback(content, filePath, language, config, "syntax_errors");
    }

    try {
      const chunks = implementation.syntax(content, filePath, language, parsed.rootNode, config);

      return { strategy: "syntax", chunks };
    } catch {
      return textFallback(content, filePath, language, config, "syntax_chunking_failed");
    }
  };

  function textFallback(
    content: string,
    filePath: string,
    language: string,
    config: ChunkingConfig,
    fallbackReason: ChunkingFallbackReason,
  ): ChunkFileResult {
    return {
      strategy: "text",
      chunks: implementation.text(content, filePath, language, config),
      fallbackReason,
    };
  }
}

export const chunkFile = createChunkDispatcher();

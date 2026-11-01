import { fetchGitHubBlobBytes } from "../../github";
import { chunkFile } from "../chunking/dispatcher";
import { getParserLanguage } from "../chunking/parser";
import { formatDocumentEmbeddingInput } from "../embeddings/retrieval-input";
import { validateFileContent } from "./content-validation";

import { DEFAULT_CHUNKING_CONFIG } from "../chunking/constants";
import { DEFAULT_INDEXING_BUDGET } from "./constants";

import type { FileProcessingOptions, FileProcessingResult, PrioritizedRepositoryFile } from "./types";

interface FileProcessingDependencies {
  fetchBytes: typeof fetchGitHubBlobBytes;
  validate: typeof validateFileContent;
  chunk: typeof chunkFile;
  format: typeof formatDocumentEmbeddingInput;
}

const defaults: FileProcessingDependencies = {
  fetchBytes: fetchGitHubBlobBytes,
  validate: validateFileContent,
  chunk: chunkFile,
  format: formatDocumentEmbeddingInput,
};

const languageExtensions: Record<string, string> = {
  ".py": "python", ".java": "java", ".go": "go", ".rs": "rust", ".rb": "ruby",
  ".php": "php", ".cs": "csharp", ".cpp": "cpp", ".c": "c", ".h": "c",
  ".kt": "kotlin", ".swift": "swift", ".html": "html", ".css": "css", ".scss": "scss",
  ".vue": "vue", ".svelte": "svelte", ".md": "markdown", ".mdx": "mdx",
  ".rst": "rst", ".txt": "text", ".json": "json", ".yaml": "yaml", ".yml": "yaml",
  ".toml": "toml", ".xml": "xml", ".sql": "sql", ".graphql": "graphql", ".proto": "protobuf",
};

export function createFileProcessor(overrides: Partial<FileProcessingDependencies> = {}) {
  const dependencies = { ...defaults, ...overrides };

  return async function processRepositoryFile(
    owner: string,
    repository: string,
    file: PrioritizedRepositoryFile,
    options: FileProcessingOptions = {},
  ): Promise<FileProcessingResult> {
    const entry = file.entry;
    if (entry.type !== "blob") return { ok: false, file, stage: "validation", reason: "not_a_file" };

    const maxFileSizeBytes = options.maxFileSizeBytes ?? DEFAULT_INDEXING_BUDGET.maxFileSizeBytes;
    const chunkingConfig = options.chunkingConfig ?? DEFAULT_CHUNKING_CONFIG;
    let bytes: Uint8Array;
    try {
      const result = await dependencies.fetchBytes(owner, repository, entry.sha);
      if (!result.ok) return { ok: false, file, stage: "retrieval", reason: "retrieval_failed", statusCode: result.statusCode, message: result.message };
      bytes = result.data.bytes;
    } catch {
      return { ok: false, file, stage: "retrieval", reason: "unexpected_error", message: "Unable to retrieve repository file." };
    }

    let content: string;
    let sizeBytes: number;
    try {
      const result = dependencies.validate(bytes, maxFileSizeBytes);
      if (!result.valid) return { ok: false, file, stage: "validation", reason: result.reason };
      content = result.content;
      sizeBytes = result.sizeBytes;
    } catch {
      return { ok: false, file, stage: "validation", reason: "unexpected_error", message: "Unable to validate repository file." };
    }

    try {
      const language = options.language ?? languageFor(entry.path);
      const result = await dependencies.chunk(content, entry.path, language, chunkingConfig);
      const embeddingInputs = result.chunks.map((chunk) => dependencies.format(chunk));
      return {
        ok: true, file, sizeBytes, strategy: result.strategy,
        ...(result.fallbackReason === undefined ? {} : { fallbackReason: result.fallbackReason }),
        chunks: result.chunks, embeddingInputs,
      };
    } catch {
      return { ok: false, file, stage: "processing", reason: "unexpected_error", message: "Unable to process repository file." };
    }
  };
}

export const processRepositoryFile = createFileProcessor();

function languageFor(path: string): string {
  const parserLanguage = getParserLanguage(path);
  if (parserLanguage) return parserLanguage;
  const filename = path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1).toLowerCase();
  const dot = filename.lastIndexOf(".");
  if (dot > 0 && Object.hasOwn(languageExtensions, filename.slice(dot))) return languageExtensions[filename.slice(dot)];
  if (filename === "dockerfile" || filename === "makefile" || filename === "jenkinsfile") return filename;
  return "text";
}

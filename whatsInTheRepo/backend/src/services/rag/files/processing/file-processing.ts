import { fetchGitHubBlobBytes } from "../../../github";
import { chunkFile } from "../../chunking/dispatcher";
import { getParserLanguage } from "../../chunking/parser";
import { validateChunkingConfig } from "../../chunking/text-chunking";
import { formatDocumentEmbeddingInput } from "../../embeddings/retrieval-input";
import { validateFileContent } from "../validation";

import { DEFAULT_CHUNKING_CONFIG } from "../../chunking/constants";
import { DEFAULT_INDEXING_BUDGET } from "../selection";
import { DEFAULT_FILE_PROCESSING_CONCURRENCY } from "./constants";

import type { PrioritizedRepositoryFile } from "../types";
import type {
  FileProcessingDependencies,
  FileProcessingOptions,
  FileProcessingResult,
  FileRetrievalResult,
  RepositoryFilesProcessingOptions,
  RepositoryFilesProcessingResult,
  ValidatedRepositoryFile,
} from "./types";

const defaults: FileProcessingDependencies = {
  fetchBytes: fetchGitHubBlobBytes,
  validate: validateFileContent,
  chunk: chunkFile,
  format: formatDocumentEmbeddingInput,
};

const languageExtensions: Record<string, string> = {
  ".py": "python",
  ".java": "java",
  ".go": "go",
  ".rs": "rust",
  ".rb": "ruby",
  ".php": "php",
  ".cs": "csharp",
  ".cpp": "cpp",
  ".c": "c",
  ".h": "c",
  ".kt": "kotlin",
  ".swift": "swift",
  ".html": "html",
  ".css": "css",
  ".scss": "scss",
  ".vue": "vue",
  ".svelte": "svelte",
  ".md": "markdown",
  ".mdx": "mdx",
  ".rst": "rst",
  ".txt": "text",
  ".json": "json",
  ".yaml": "yaml",
  ".yml": "yaml",
  ".toml": "toml",
  ".xml": "xml",
  ".sql": "sql",
  ".graphql": "graphql",
  ".proto": "protobuf",
};

export function createFileProcessor(overrides: Partial<FileProcessingDependencies> = {}) {
  const dependencies = { ...defaults, ...overrides };

  return async function processRepositoryFile(
    owner: string,
    repository: string,
    file: PrioritizedRepositoryFile,
    options: FileProcessingOptions = {},
  ): Promise<FileProcessingResult> {
    const validated = await retrieveFile(owner, repository, file, options, dependencies);

    if (!validated.ok) {
      return validated;
    }

    return processValidatedFile(validated, options, dependencies);
  };
}

export const processRepositoryFile = createFileProcessor();

export function createRepositoryFilesProcessor(
  overrides: Partial<FileProcessingDependencies> = {},
) {
  const dependencies = { ...defaults, ...overrides };

  return async function processRepositoryFiles(
    owner: string,
    repository: string,
    files: readonly PrioritizedRepositoryFile[],
    options: RepositoryFilesProcessingOptions = {},
  ): Promise<RepositoryFilesProcessingResult> {
    const limits = validateRepositoryProcessingOptions(options);
    const result: RepositoryFilesProcessingResult = {
      processedFiles: [],
      failedFiles: [],
      deferredFiles: [],
      totalProcessedBytes: 0,
    };

    for (let offset = 0; offset < files.length;) {
      const group = files.slice(
        offset,
        offset + Math.min(limits.concurrency, files.length - offset),
      );

      offset += group.length;
      const retrieved = await Promise.all(
        group.map((file) => retrieveFile(owner, repository, file, options, dependencies)),
      );

      for (const validated of retrieved) {
        if (!validated.ok) {
          result.failedFiles.push(validated);
          continue;
        }

        if (validated.sizeBytes > limits.maxTotalSizeBytes - result.totalProcessedBytes) {
          result.deferredFiles.push({ file: validated.file, reason: "total_size_limit" });
          continue;
        }

        const processed = await processValidatedFile(validated, options, dependencies);

        if (!processed.ok) {
          result.failedFiles.push(processed);
          continue;
        }

        result.processedFiles.push(processed);
        result.totalProcessedBytes += validated.sizeBytes;
      }
    }

    return result;
  };
}

export const processRepositoryFiles = createRepositoryFilesProcessor();

export function retrieveAndValidateRepositoryFile(
  owner: string,
  repository: string,
  file: PrioritizedRepositoryFile,
  options: FileProcessingOptions = {},
): Promise<FileRetrievalResult> {
  return retrieveFile(owner, repository, file, options, defaults);
}

export function chunkAndFormatRepositoryFile(
  validated: ValidatedRepositoryFile,
  options: FileProcessingOptions = {},
): Promise<FileProcessingResult> {
  return processValidatedFile(validated, options, defaults);
}

async function retrieveFile(
  owner: string,
  repository: string,
  file: PrioritizedRepositoryFile,
  options: FileProcessingOptions,
  dependencies: FileProcessingDependencies,
): Promise<FileRetrievalResult> {
  const entry = file.entry;

  if (entry.type !== "blob") {
    return { ok: false, file, stage: "validation", reason: "not_a_file" };
  }

  const maxFileSizeBytes = options.maxFileSizeBytes ?? DEFAULT_INDEXING_BUDGET.maxFileSizeBytes;
  let bytes: Uint8Array;

  try {
    const result = await dependencies.fetchBytes(owner, repository, entry.sha);

    if (!result.ok) {
      return {
        ok: false,
        file,
        stage: "retrieval",
        reason: "retrieval_failed",
        statusCode: result.statusCode,
        message: result.message,
      };
    }

    bytes = result.data.bytes;
  } catch {
    return {
      ok: false,
      file,
      stage: "retrieval",
      reason: "unexpected_error",
      message: "Unable to retrieve repository file.",
    };
  }

  try {
    const result = dependencies.validate(bytes, maxFileSizeBytes);

    if (!result.valid) {
      return { ok: false, file, stage: "validation", reason: result.reason };
    }

    return { ok: true, file, content: result.content, sizeBytes: result.sizeBytes };
  } catch {
    return {
      ok: false,
      file,
      stage: "validation",
      reason: "unexpected_error",
      message: "Unable to validate repository file.",
    };
  }
}

async function processValidatedFile(
  validated: ValidatedRepositoryFile,
  options: FileProcessingOptions,
  dependencies: FileProcessingDependencies,
): Promise<FileProcessingResult> {
  const { file, content, sizeBytes } = validated;

  try {
    const language = options.language ?? languageFor(file.entry.path);
    const chunkingConfig = options.chunkingConfig ?? DEFAULT_CHUNKING_CONFIG;
    const result = await dependencies.chunk(content, file.entry.path, language, chunkingConfig);
    const embeddingInputs = result.chunks.map((chunk) => dependencies.format(chunk));

    return {
      ok: true,
      file,
      sizeBytes,
      strategy: result.strategy,
      ...(result.fallbackReason === undefined ? {} : { fallbackReason: result.fallbackReason }),
      chunks: result.chunks,
      embeddingInputs,
    };
  } catch {
    return {
      ok: false,
      file,
      stage: "processing",
      reason: "unexpected_error",
      message: "Unable to process repository file.",
    };
  }
}

function validateRepositoryProcessingOptions(options: RepositoryFilesProcessingOptions): {
  concurrency: number;
  maxTotalSizeBytes: number;
} {
  if (options === null || typeof options !== "object" || Array.isArray(options)) {
    throw new TypeError("Repository file processing options must be an object.");
  }

  if (options.maxFileSizeBytes !== undefined) {
    validateBudget(options.maxFileSizeBytes, "maxFileSizeBytes");
  }

  const maxTotalSizeBytes =
    options.maxTotalSizeBytes === undefined
      ? DEFAULT_INDEXING_BUDGET.maxTotalSizeBytes
      : options.maxTotalSizeBytes;

  validateBudget(maxTotalSizeBytes, "maxTotalSizeBytes");
  if (options.concurrency !== undefined) {
    validateConcurrency(options.concurrency);
  }

  const concurrency = options.concurrency ?? DEFAULT_FILE_PROCESSING_CONCURRENCY;

  if (options.chunkingConfig !== undefined) {
    validateChunkingConfig(options.chunkingConfig);
  }

  if (
    options.language !== undefined &&
    (typeof options.language !== "string" || options.language.trim().length === 0)
  ) {
    throw new TypeError("language must be a nonempty string.");
  }

  return { concurrency, maxTotalSizeBytes };
}

function validateBudget(value: number, field: string): void {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new TypeError(`${field} must be a nonnegative safe integer (>= 0).`);
  }
}

function validateConcurrency(value: number): void {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) {
    throw new TypeError("concurrency must be a positive safe integer (> 0).");
  }
}

function languageFor(path: string): string {
  const parserLanguage = getParserLanguage(path);

  if (parserLanguage) {
    return parserLanguage;
  }

  const filename = path
    .slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1)
    .toLowerCase();
  const dot = filename.lastIndexOf(".");

  if (dot > 0 && Object.hasOwn(languageExtensions, filename.slice(dot))) {
    return languageExtensions[filename.slice(dot)];
  }

  if (filename === "dockerfile" || filename === "makefile" || filename === "jenkinsfile") {
    return filename;
  }

  return "text";
}

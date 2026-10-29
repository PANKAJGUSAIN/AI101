import type { ChunkingConfig, EmbeddingFailureReason, EmbeddingRetryConfig, IndexingBudget } from "./types";

export const ALLOWED_EXTENSIONS: ReadonlySet<string> = new Set([
  ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs",
  ".py", ".java", ".go", ".rs", ".rb", ".php", ".cs", ".cpp", ".c", ".h", ".kt", ".swift",
  ".html", ".css", ".scss", ".vue", ".svelte",
  ".md", ".mdx", ".rst", ".txt",
  ".json", ".yaml", ".yml", ".toml", ".xml", ".sql", ".graphql", ".proto",
]);

export const EXCLUDED_DIRECTORIES: ReadonlySet<string> = new Set([
  "node_modules", ".git", "dist", "build", "coverage", ".next", ".nuxt",
  "__pycache__", ".venv", "venv", ".cache",
]);

export const EXCLUDED_FILENAMES: ReadonlySet<string> = new Set([
  "package-lock.json", "yarn.lock", "pnpm-lock.yaml", "bun.lock", "poetry.lock",
  "cargo.lock", ".env", ".npmrc", ".pypirc",
]);

export const EXCLUDED_FILE_PATTERNS: readonly RegExp[] = [
  /^\.env(?:\.|$)/i,
  /\.min\.(js|css)$/i,
  /\.map$/i,
  /\.(pem|key|p12|pfx)$/i,
];

export const ALLOWED_FILENAMES: ReadonlySet<string> = new Set([
  "dockerfile", "makefile", "readme", "license", "jenkinsfile", "gemfile", "procfile",
]);

export const PRIORITY_SCORES = {
  projectDocumentation: 30,
  dependencyManifest: 30,
  applicationEntryPoint: 25,
  sourceCode: 20,
  architecturalDirectory: 15,
  testFile: -10,
  stylesheet: -15,
} as const;

export const PRIORITY_REASONS = {
  projectDocumentation: "project_documentation",
  dependencyManifest: "dependency_manifest",
  applicationEntryPoint: "application_entry_point",
  sourceCode: "source_code",
  architecturalDirectory: "architectural_directory",
  testFile: "test_file_penalty",
  stylesheet: "stylesheet_penalty",
} as const;

export const DOCUMENTATION_DIRECTORIES: ReadonlySet<string> = new Set(["docs"]);
export const DOCUMENTATION_EXTENSIONS: ReadonlySet<string> =
  new Set([".md", ".mdx", ".rst", ".txt"]);
export const README_FILENAME_PATTERN = /^readme(?:$|[.-].+)/i;

export const DEPENDENCY_MANIFEST_FILENAMES: ReadonlySet<string> = new Set([
  "package.json", "requirements.txt", "pyproject.toml", "pom.xml", "cargo.toml",
  "go.mod", "gemfile", "composer.json", "pubspec.yaml", "deno.json", "setup.py",
  "pipfile", "build.gradle", "build.gradle.kts",
]);
export const DEPENDENCY_MANIFEST_PATTERNS: readonly RegExp[] = [
  /^requirements[.-][a-z0-9_.-]+\.txt$/i,
];

export const ENTRY_POINT_FILENAMES: ReadonlySet<string> = new Set([
  "index", "main", "server", "app", "program", "application", "cli", "manage", "__main__",
]);
export const ENTRY_POINT_EXTENSIONS: ReadonlySet<string> = new Set([
  ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".py", ".java", ".go", ".rs",
  ".rb", ".php", ".cs", ".cpp", ".c", ".kt", ".swift",
]);
export const ENTRY_POINT_ROOT_DIRECTORIES: ReadonlySet<string> = new Set([
  "src", "backend", "frontend", "server", "client", "web", "app", "apps", "api",
]);

export const SOURCE_CODE_EXTENSIONS: ReadonlySet<string> = new Set([
  ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".py", ".java", ".go", ".rs",
  ".rb", ".php", ".cs", ".cpp", ".c", ".h", ".kt", ".swift", ".vue", ".svelte",
]);

export const ARCHITECTURAL_DIRECTORIES: ReadonlySet<string> = new Set([
  "services", "controllers", "routes", "middleware", "models", "repositories", "handlers", "api",
]);

export const TEST_DIRECTORIES: ReadonlySet<string> = new Set([
  "tests", "__tests__", "test", "spec", "specs", "__spec__",
]);
export const TEST_FILENAME_PATTERNS: readonly RegExp[] = [
  /(?:^|[._-])(?:test|tests|spec|specs)(?:[._-]|$)/i,
];
export const TEST_FILENAME_PREFIX_PATTERN = /^test/i;
export const TEST_FILENAME_SUFFIX_PATTERN = /(?:test|tests|spec|specs)$/i;

export const STYLESHEET_EXTENSIONS: ReadonlySet<string> = new Set([".css", ".scss"]);

export const DEFAULT_INDEXING_BUDGET: Readonly<IndexingBudget> = {
  maxFiles: 50,
  maxFileSizeBytes: 100 * 1024,
  maxTotalSizeBytes: 500 * 1024,
};

export const DEFAULT_CHUNKING_CONFIG: Readonly<ChunkingConfig> = {
  targetChunkSizeBytes: 2048,
  maxChunkSizeBytes: 4096,
  overlapBytes: 256,
};

export const GEMINI_EMBEDDING = {
  model: "gemini-embedding-2",
  dimensions: 768,
  endpoint: "https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2:embedContent",
  batchEndpoint: "https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2:batchEmbedContents",
  timeoutMs: 30_000,
} as const;

/** Conservative application budgets, not verified provider batch limits. */
export const DEFAULT_EMBEDDING_BATCH_CONFIG = {
  maxTokensPerInput: 8000,
  maxTokensPerBatch: 10000,
  maxInputsPerBatch: 20,
} as const;

/** Conservative application budgets, not verified Gemini quota limits. */
export const DEFAULT_EMBEDDING_RATE_LIMIT_CONFIG = {
  maxRequestsPerMinute: 80,
  maxTokensPerMinute: 24_000,
  maxRequestsPerDay: 800,
  reservedQueryTokensPerMinute: 4_000,
  minuteWindowMs: 60_000,
} as const;

/** Application-level rolling window; it may differ from Gemini's daily quota reset schedule. */
export const EMBEDDING_RATE_LIMIT_DAY_WINDOW_MS = 24 * 60 * 60 * 1000;

export const DEFAULT_EMBEDDING_RETRY_CONFIG: Readonly<EmbeddingRetryConfig> = {
  maxRetries: 3,
  baseDelayMs: 1000,
  maxDelayMs: 30000,
};

export const GEMINI_RETRIEVAL_FORMAT = {
  documentTitle: "title",
  documentContent: "text",
  queryTask: "task: code retrieval",
  queryContent: "query",
  separator: " | ",
} as const;

export const embeddingMessages = {
  configuration_error: "Gemini embedding is not configured.",
  invalid_input: "Embedding input must be a non-empty string.",
  authentication_failed: "Gemini embedding authentication failed.",
  rate_limited: "Gemini embedding rate limit exceeded. Please try again later.",
  timeout: "Gemini embedding request timed out. Please try again later.",
  provider_failure: "Gemini embedding request failed. Please try again later.",
  network_error: "Unable to reach the Gemini embedding API. Please try again later.",
  invalid_response: "Gemini embedding API returned an invalid response.",
} as const satisfies Record<EmbeddingFailureReason, string>;

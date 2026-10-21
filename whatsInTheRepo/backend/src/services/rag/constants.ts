import type { ChunkingConfig, IndexingBudget } from "./types";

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

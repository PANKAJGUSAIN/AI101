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

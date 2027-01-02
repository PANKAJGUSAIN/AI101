# RepoMind — Backend Documentation

## Overview

RepoMind (What's in the Repo?) is a repository explorer for public GitHub repositories. The backend retrieves repository metadata, directory structures and source files. Standalone RAG foundations include file filtering, prioritization, budget selection, raw-byte retrieval and content validation, text chunking, syntax parsing, syntax-aware chunking, the common chunking dispatcher, embedding input enrichment and standalone single-input and synchronous batch Gemini embedding generation. The indexing pipeline and repository-aware AI assistant are not yet integrated.

## Stack

- Node.js, Express, TypeScript
- GitHub REST API using native fetch
- Supabase PostgreSQL via `@supabase/supabase-js`
- React, TypeScript and Vite frontend

## System architecture

The application separates presentation, repository orchestration, external GitHub access and persistence. The browser calls the Express API; it does not access the database using privileged credentials.

```mermaid
flowchart TD
    UI["React frontend"] --> API["Express routes and controllers"]
    API --> S["Repository service"]
    S --> G["GitHub service"]
    G --> GH["GitHub REST API"]
    S --> ST["Repository store"]
    S --> L["Local state per active initialization"]
    ST --> DB["Supabase PostgreSQL"]
```

| Layer | Responsibility |
| --- | --- |
| Frontend | URL input, initialization polling, directory explorer, source viewer and temporary file cache |
| Routes and controllers | HTTP request handling, validation boundaries and response contracts |
| Repository service | Initialization orchestration, progress transitions, tree construction and file content retrieval |
| GitHub service | Metadata, commit/tree SHA, recursive tree and blob retrieval |
| Repository store | Database writes, status, paginated tree reads and selected file lookups |
| RAG service | Standalone eligibility filtering, relevance ranking, budget selection and content validation; indexing and retrieval orchestration are planned |
| PostgreSQL | Durable repository metadata, status and flat tree entries |

### Initialization sequence (current behavior)

```mermaid
sequenceDiagram
    participant F as Frontend
    participant B as Express backend
    participant D as PostgreSQL
    participant G as GitHub API
    F->>B: POST /api/repositories
    B->>D: Insert initial repository record
    B-->>F: HTTP 202 + repositoryId
    Note over B: Schedule initialization with setImmediate
    B->>G: Fetch metadata, tree SHA and recursive tree
    G-->>B: Repository metadata and flat entries
    B->>D: Persist intermediate progress
    B->>B: Build nested tree
    B->>D: Persist storing_repository at 95%
    B->>D: Insert flat tree entries in batches
    B->>D: Persist completed at 100%
    Note over B: Track last acknowledged record locally after each successful write
    loop Until completed or failed
        F->>B: GET repository status
        B->>D: Read repository status
        alt Completed
            B->>D: Read flat entries in pages of 500
            B->>B: Reconstruct nested tree
        end
        B-->>F: Status and progress (tree when completed)
    end
    Note over F: Open workspace on completion
```

Intermediate progress writes occur throughout initialization; the diagram groups them for readability. Flat entries are inserted at 95% before completion is persisted.

### File browsing and data representation

The flat tree preserves GitHub paths, object types and SHAs for lookup. The nested tree is a derived representation for the directory explorer. When a user selects a file, the backend looks up its path in Supabase and fetches the corresponding blob from GitHub. The frontend caches the decoded content in memory to avoid repeat requests during the session.

```mermaid
erDiagram
    repositories ||--o{ repository_files : contains
    repositories {
        uuid repository_id PK
        text status
        jsonb repository_metadata
        text tree_sha
    }
    repository_files {
        uuid file_id PK
        uuid repository_id FK
        text path
        text type
        text sha
        bigint size
    }
```

### Architectural decisions and trade-offs

| Decision | Rationale and trade-off |
| --- | --- |
| HTTP 202 and polling | Keeps initialization off the initial request's critical path and exposes progress. Polling adds requests; the current background scheduling is not deployment-safe. |
| Separate repository and file tables | Enables path-level queries, uniqueness constraints and future relationships to code chunks. A single JSONB tree would be simpler for whole-tree reads. |
| Flat tree plus derived nested tree | Supports file lookup and hierarchical presentation without persisting duplicate tree representations. |
| Fetch source content on demand | Avoids eagerly downloading every source file for browsing, at the cost of GitHub requests on cache misses. |
| Sequential batches of 500 | Reduces database request count and bounds each insertion payload; the batch size is an initial tuning choice, not a PostgreSQL requirement. |
| Database-first status updates | Avoids reporting successful completion in memory before durable status is written; separate writes still require failure recovery. |
| Database-backed repository state | Preserves existing API behavior while removing process-local repository storage. Status and file-content reads survive restart; in-flight initialization is not durable. |
| Modular monolith for RAG | Keeps RAG in the backend as a loosely coupled module, with an explicit public interface, so it can be extracted into a microservice later without introducing a separate service now. |
| Hybrid indexing | Plans an initial pass over high-value files, followed by on-demand indexing for additional eligible files. Eligibility filtering is separate from indexing priority and is not wired into repository initialization or routes yet. |

### Planned AI architecture and implemented foundations

The intended RAG pipeline will index eligible files, chunk relevant source code, generate embeddings, store searchable vectors in PostgreSQL using pgvector, retrieve relevant chunks for a question and supply them as context to Gemini. File eligibility filtering, prioritization, budget selection, raw-byte retrieval, content validation, separator-aware text chunking, WebAssembly syntax parsing, syntax-aware chunking, the common chunking dispatcher, embedding input enrichment and single-input embedding generation are implemented as standalone building blocks. Retrieval parameters, orchestration and deployment-safe indexing remain planned. The existing explorer does not yet provide repository-aware AI answers.

### RAG source layout

Start with [the public RAG entry point](src/services/rag/index.ts). Callers outside RAG
continue to import from `services/rag`. Within RAG, each feature owns its public
exports in `index.ts`, data structures in `types.ts` and any feature-specific defaults.

| Folder | Responsibility | Where to start |
| --- | --- | --- |
| [files](src/services/rag/files/index.ts) | Filter and rank paths, apply indexing budgets and validate file bytes | `filterRepositoryFiles`, `selectFilesForIndexing` |
| [chunking](src/services/rag/chunking/index.ts) | Parse source and choose syntax-aware or plain text splitting | `chunkFile` in `dispatcher.ts` |
| [embeddings](src/services/rag/embeddings/index.ts) | Format documents and queries, estimate tokens, plan batches and call Gemini | `planEmbeddingBatches`, `generateBatchEmbeddings` |
| [execution](src/services/rag/execution/index.ts) | Decide when requests can run, retry failures and schedule batches | `createEmbeddingScheduler`, `createEmbeddingExecutionService` |

Shared file records live in [files/types.ts](src/services/rag/files/types.ts).
Shared embedding batch and input types live in [embeddings/types.ts](src/services/rag/embeddings/types.ts).
Feature-specific options and results stay in the corresponding subfolder.

Within [files](src/services/rag/files), use `filtering/` for eligibility rules,
`selection/` for ranking and budget decisions, `validation/` for raw bytes and
`processing/` for retrieval, chunking and formatting.

Within [embeddings](src/services/rag/embeddings), use `preparation/` to trace inputs
back to source chunks, `batch-planning/` to group inputs and `generation/` for
provider requests and responses. Input formatting and token estimation stay
alongside these folders because they reuse existing types.

For example, change how a batch is formed in `embeddings/batch-planning/batch-planning.ts`.
Change when a failed batch runs again in `execution/retry-policy.ts`.

### RAG service flow

The following diagram describes the intended composition of the standalone functions already implemented. Solid arrows represent the proposed data flow, not an existing integrated execution path.

```mermaid
flowchart TD
    A["Repository flat tree"] --> B["filterRepositoryFiles"]
    B --> C["Eligible files"]
    B --> X["Excluded files with reasons"]
    C --> D["prioritizeRepositoryFiles"]
    D --> E["selectFilesForIndexing"]
    E --> F["Selected files"]
    E --> Y["Deferred files with reasons"]
    F --> G["fetchGitHubBlobBytes"]
    G --> H["validateFileContent"]
    G --> Z["Retrieval failure"]
    H --> I["Validated source text"]
    H --> W["Rejected content with reason"]
    I -.-> J["Secret redaction - deferred"]
    J -.-> Q["chunkFile dispatcher - implemented"]
    Q -->|Supported extension| P["Tree-sitter parser"]
    Q -->|Unsupported extension| K["Text chunking"]
    P -->|Valid syntax| L["Syntax-aware chunking"]
    P -->|Parse failure or syntax errors| K
    L -->|Syntax chunking failure or oversized indivisible region| K
```

File filtering, prioritization, selection, raw-byte retrieval, validation, chunking, parsing, chunk dispatch, embedding input enrichment and single-input embedding generation are implemented independently. The orchestration connecting them, cumulative actual-byte budget enforcement and handling of per-file retrieval failures remain to be implemented. Secret handling is a prerequisite for live external embedding of arbitrary repository content.

### Shared blob retrieval flow

```mermaid
flowchart TD
    A["GitHub Blob API"] --> B["Shared request client and response validation"]
    B --> C["Base64 decode into Buffer"]
    C --> D["fetchGitHubBlobBytes returns raw bytes"]
    D --> E["fetchGitHubBlob converts bytes to UTF-8"]
    E --> F["Existing file explorer"]
    D -.-> G["RAG content validator"]
    G -.-> H["Validated text or rejection reason"]
```

The file explorer path is implemented. Dashed arrows show the planned connection to the standalone RAG validator.

### Planned indexing and question-answering flow

```mermaid
flowchart TD
    subgraph Indexing["Indexing - planned"]
        A["Selected and validated source"] --> S["Secret handling"]
        S --> B["Code-aware chunks and metadata"]
        B --> C["Embedding model"]
        C --> D["PostgreSQL vector storage"]
    end
    subgraph Query["Question answering - planned"]
        Q["User question"] --> E["Query embedding"]
        E --> F["Similarity retrieval"]
        D --> F
        F --> G["Relevant chunks and source references"]
        G --> H["Context construction and safety checks"]
        Q --> H
        H --> I["Gemini"]
        I --> J["Grounded answer with source references"]
    end
    F -.-> K["On-demand indexing of additional eligible files"]
    K -.-> A
```

The full indexing and question-answering pipeline is planned, not operational. Empirically tuned chunking parameters, retrieval thresholds and on-demand expansion policy are not finalized.

### RAG file filtering

`src/services/rag/index.ts` exports `filterRepositoryFiles()` and its public result and exclusion types. It accepts existing repository tree entries, returns eligible and excluded entries in their original order, and does not mutate them. Consumers can use it without coupling to the repository controller, GitHub fetching or Supabase.

Rules are evaluated in this order, with case-insensitive matching:

1. Reject non-blob tree entries as `not_a_file`.
2. Reject exact excluded directory segments such as `node_modules`, `.git`, `dist`, `build`, `coverage`, `.next`, `.nuxt`, `__pycache__`, `.venv`, `venv` and `.cache` as `excluded_directory`. `src/build-utils/` remains eligible.
3. Reject lockfiles and explicitly excluded filenames (`package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`, `bun.lock`, `poetry.lock`, `Cargo.lock`, `.env`, `.npmrc`, `.pypirc`) as `excluded_filename`.
4. Reject sensitive filename patterns (`.env` variants, `.pem`, `.key`, `.p12`, `.pfx`), minified JavaScript/CSS and source maps as `excluded_pattern`.
5. Accept extensionless `Dockerfile`, `Makefile`, `README`, `LICENSE`, `Jenkinsfile`, `Gemfile` and `Procfile`.
6. Accept supported JavaScript/TypeScript, Python, Java, Go, Rust, Ruby, PHP, C#, C/C++, Kotlin and Swift extensions; web files; Markdown/MDX, reStructuredText and text documentation; and JSON, YAML, TOML, XML, SQL, GraphQL and protobuf configuration or schema files. Test files such as `AuthService.test.ts` are eligible.
7. Reject remaining extensions as `unsupported_extension`.

Blocklists take precedence over allowlists, and large eligible files are not excluded here. Eligibility is independent of priority: initial high-value indexing and later on-demand indexing must implement their own selection and budgets. Filename-based filtering cannot guarantee detection of sensitive or binary content (for example, a secret in an allowed `.ts` file or binary bytes under an allowed extension). Standalone content validation is implemented but not integrated; file-size limits and indexing budgets are handled by the separate selection function. The filter does not fetch or inspect content.

### RAG file prioritization

`prioritizeRepositoryFiles()` ranks eligible entries without fetching content, mutating inputs or applying an indexing budget. Each result retains the original entry, numeric score and scoring reasons. Categories are additive and contribute at most once.

| Category | Score |
| --- | ---: |
| Project documentation | +30 |
| Dependency manifests | +30 |
| Application entry points | +25 |
| Source code (including Vue and Svelte components) | +20 |
| Architectural directories | +15 |
| Test files | -10 |
| Stylesheets | -15 |

Entry point detection uses conservative filename and location heuristics: root files, src, known application roots and apps/<name>/src qualify when the filename matches. Nested service and utility barrels do not. Sorting uses descending score, ascending known byte size, unknown size last, then case-insensitive path comparison with original-path tie-breaking. Size does not change relevance. Negative and zero scores remain eligible.

Documentation scoring grants the directory-based bonus only to .md, .mdx, .rst and .txt files in documentation directories. README matching remains independent of directory location. Source examples, stylesheets and manifests do not receive a documentation bonus merely because they are under docs/.

The hybrid indexing design separates eligibility, relevance ranking and budget selection. The weights are initial heuristics, not measured retrieval quality. Ranking is O(n log n) assuming bounded path lengths and fixed rules.

Limitations and TODOs:
- Reconcile filtering with recognized manifests: go.mod, Pipfile, build.gradle and build.gradle.kts are currently rejected by the filter.
- Improve nested monorepo entry point detection; arbitrary deeper application roots may be missed.
- Evaluate ranking quality with representative repositories and questions; validate indexing budgets empirically and integrate the standalone content validator.

### RAG indexing budget selection

`selectFilesForIndexing(prioritizedFiles, budget)` performs deterministic, greedy whole-file selection in existing priority order. The agreed configurable starting budgets are 50 files, 100 KiB per file and 500 KiB cumulative source size; these are not verified provider limits. The default constant itself has not been independently inspected.

The function validates budget fields as nonnegative safe integers. For each entry, it checks file count, known valid size, individual size and remaining cumulative size, in that order. Deferred entries carry one reason: file_count_limit, unknown_size, file_size_limit or total_size_limit. It continues evaluating subsequent files after deferral, preserves relative order and original metadata, permits zero-byte files and exact budget boundaries, and returns selectedFiles, deferredFiles and totalSelectedBytes. Comparing against remaining bytes avoids unsafe integer addition.

Selection is O(n) time and O(n) output space, with O(1) auxiliary space excluding output. Greedy selection respects priority but does not optimize all possible combinations. Byte sizes approximate resource consumption, not embedding tokens. Deferred files remain eligible for future on-demand indexing. Selection is not integrated into initialization, does not fetch content or resolve unknown sizes, and does not generate chunks or embeddings.

### RAG file preparation orchestration

`prepareRepositoryFiles(entries, budget = DEFAULT_INDEXING_BUDGET)` composes filtering, prioritization and budget selection in that order. Its `FilePreparationResult` extends `FileSelectionResult` with excludedFiles, preserving scores, exclusion and deferral reasons and total selected bytes. It is synchronous, performs no I/O, and does not mutate inputs. Returned entries retain original references; this is not a deep-copy boundary.

Verification: 353 backend tests passed, including seven new orchestration tests (developer-reported). Implementation, exports and tests statically reviewed in commit 6cb8ea3a46c03a336b5074dde2096cd2d34ddff6.

### RAG single-file processing orchestration

`processRepositoryFile(owner, repository, file, options?)` accepts prioritized file metadata, rejects non-blob entries, fetches raw bytes by SHA, validates actual size and content, dispatches chunking, and formats each chunk for document embedding. Success preserves file metadata, actual byte size, strategy, optional fallback reason, chunks and positionally corresponding embedding inputs. Failures retain file metadata and distinguish retrieval, validation and processing stages. The injectable factory supports deterministic testing.

This stage performs no embedding API calls or database writes. Repository-wide concurrency and actual aggregate byte budgets remain pending. Secret redaction remains a prerequisite for unrestricted public indexing; use synthetic or reviewed content for testing.

Verification: 363 backend tests passed including ten new tests, typecheck, build, lint and strict test typechecking (developer-reported). Implementation, types, exports and tests statically reviewed in 008e1755fc7ce6ee93f24af7226ff85d9fad2d26.

### RAG repository-wide file processing

`processRepositoryFiles()` retrieves and validates prioritized files in bounded groups (default concurrency five), then chunks and formats admitted files sequentially in input priority order. Actual validated bytes determine aggregate budget admission; only successfully processed files consume the budget. Results separate processed, failed and deferred files and report totalProcessedBytes. Configuration is validated before networking. The reusable retrieval and formatting stages preserve the existing single-file processor.

Concurrency is per invocation, not global. Group barriers can leave retrieval slots idle, and the indexing byte budget does not cap total downloaded bytes or peak memory. Secret redaction remains pending.

Static review: 8b358f01e2d3ec5ecdf0f793ba05f0e9f64a1b07 and 427b191a997617622e855b8f89e596eb40d40711, including ten new tests. Final test execution count not yet reported.

### Shared raw-byte blob retrieval

`fetchGitHubBlobBytes(owner, repository, sha)` reuses the shared GitHub request client and existing blob response validator, returning a Buffer decoded from Base64 in `data.bytes`. The existing `fetchGitHubBlob()` delegates to it and converts successful bytes to UTF-8 text, preserving its response contract and error propagation. Raw retrieval preserves null bytes and invalid UTF-8 sequences for later content validation; text retrieval retains its previous replacement-character behavior. Base64 validation is unchanged and Buffer decoding is permissive; strict malformed-Base64 rejection has not been verified. No RAG orchestration or frontend changes were made.

### RAG content validation

`validateFileContent(bytes: Uint8Array, maxFileSizeBytes: number)` is a standalone pure validator accepting raw bytes, including Node.js Buffer inputs. It validates the configured limit as a nonnegative safe integer, checks actual byte size, rejects empty arrays and null bytes, decodes using TextDecoder with fatal UTF-8 decoding, and rejects whitespace-only text. Successful results contain the decoded content and original byte count. Failure reasons are file_size_limit, empty_content, binary_content and invalid_encoding. Exact size boundaries are accepted; trimming is used only to detect empty text.

Null-byte detection and strict UTF-8 decoding are heuristics, not comprehensive binary detection. Non-UTF-8 files are unsupported. TextDecoder strips an initial UTF-8 BOM by default. Secret redaction and generated-code detection are not implemented. Raw-byte GitHub blob retrieval is now available, but the validator is not yet connected to retrieval or initialization.

### RAG text chunking

`chunkText(content, filePath, language, config = DEFAULT_CHUNKING_CONFIG): CodeChunk[]` is a standalone pure text chunker. It is the fallback for unsupported languages and future oversized syntax blocks.

| Configuration | Default |
| --- | ---: |
| targetChunkSizeBytes | 2048 |
| maxChunkSizeBytes | 4096 |
| overlapBytes | 256 |

Configuration values must be safe integers; target is at least four bytes, maximum is at least target, and overlap is nonnegative and smaller than target. These defaults are starting values, not empirically optimized model limits.

```mermaid
flowchart TD
    A["Source text"] --> B["Validate configuration"]
    B --> C{"Empty or whitespace only?"}
    C -->|Yes| D["Return empty array"]
    C -->|No| E{"Fits maximum?"}
    E -->|Yes| F["Return single chunk"]
    E -->|No| G["Index source offsets, bytes, lines and separators"]
    G --> H["Choose bounded overlap"]
    H --> I["Compute target and maximum end"]
    I --> J["Choose blank line, newline, whitespace or code-point boundary"]
    J --> K["Emit source slice and metadata"]
    K --> L{"More new source?"}
    L -->|Yes| H
    L -->|No| M["Return chunks"]
```

The algorithm uses hierarchical separator selection rather than recursive function calls. Cumulative UTF-8 byte counts and binary searches avoid repeated full-source scans. CRLF is treated as an indivisible unit; source text and separators are preserved. Overlap is bounded by the configured limit and maximum chunk size, with space reserved for new source. The target measures new source text; overlap may increase the emitted size up to the maximum. Separator preferences can yield small chunks.

Each chunk contains filePath, language, content, chunkIndex (zero-based), startLine and endLine (one-based inclusive), and sizeBytes. Optional symbolName and symbolType are unset by the text chunker. Line positions come from source offsets, not substring searches. Trailing line endings do not create an extra empty line in metadata.

For n source characters, k chunks and E emitted characters including overlap, the reported complexity is O(n + k log n + E) time and O(n + E) space including output. The supplied implementation was statically reviewed; the 168 passing tests, typecheck, build and strict test checking are developer-reported.

Limitations: Unicode code points are preserved for valid UTF-8 input, but grapheme clusters may be split. Text chunking does not understand syntax. Indexing integration, provider-specific token validation and pipeline orchestration remain pending. Original chunk content remains separate from enriched embedding input. Dependency-aware retrieval is deferred.

### RAG syntax parser

The standalone parser supports JavaScript (.js, .jsx, .mjs, .cjs), TypeScript (.ts) and TSX (.tsx), with case-insensitive extension selection. It produces syntax trees, not chunks.

| Dependency | Pinned version | Compatibility |
| --- | --- | --- |
| web-tree-sitter | 0.25.10 | Runtime ABI 13–15 |
| tree-sitter-javascript | 0.25.0 | Grammar ABI 15 |
| tree-sitter-typescript | 0.23.2 | TypeScript and TSX grammar ABI 14 |
| @types/emscripten | 1.41.6 | Development typings |

Runtime and grammar WASM assets are resolved via literal require.resolve paths from installed production packages; no runtime downloads are required.

```mermaid
flowchart TD
    A["Source and file path"] --> B{"Supported extension?"}
    B -->|No| C["Unsupported language result"]
    B -->|Yes| D["Await shared runtime initialization"]
    D --> E["Await cached grammar promise"]
    E --> F["Create parser and assign grammar"]
    F --> G["Parse source"]
    G --> H["Snapshot syntax tree and diagnostics"]
    H --> I["Release tree and parser"]
    I --> J["Return detached SyntaxNode tree"]
    D -.-> K["Typed operational failure"]
    E -.-> K
    F -.-> K
    G -.-> K
```

Runtime initialization and grammar loading share promises across concurrent calls. Rejected promises are evicted to permit retries; grammar assignment failures also evict the corresponding cached promise. Each parse owns its parser and tree, with cleanup attempted in finally. Successfully loaded grammars remain cached for the process lifetime. The detached snapshot includes named and unnamed nodes, optional names, source offsets, positions and error flags. Callers do not manage WASM resources. Copying the full tree incurs additional memory and processing overhead.

The discriminated ParseSourceResult distinguishes unsupported_language, initialization_failed, grammar_load_failed and parsing_failed. A successful parse may still contain syntax errors or missing nodes; diagnostics are returned separately. The future chunker must choose a fallback policy.

For the pinned runtime, developer-reported integration tests confirm UTF-16 code-unit offsets and columns for string input, exclusive end indices and zero-based rows. Use source.slice(startIndex, endIndex) to extract text and Buffer.byteLength to enforce UTF-8 chunk limits. Do not apply these offsets directly to UTF-8 buffers.

Verification: 181 backend tests passed, including 13 parser tests; typecheck, build, strict test typechecking and compiled-backend loading of all four WASM assets passed, as reported by the developer. The supplied parser and types were statically reviewed, not independently executed. Vercel artifact tracing and deployment remain unverified. The common dispatcher now consumes this parser; indexing integration remains pending.

### RAG syntax-aware chunking

`chunkSyntax(content, filePath, language, rootNode, config = DEFAULT_CHUNKING_CONFIG): CodeChunk[]` is a standalone synchronous function accepting an already-parsed, error-free SyntaxNode tree. It does not initialize the parser or perform I/O. The public text chunker retains its existing interface; the internal chunkTextRanges helper exposes exact UTF-16 source offsets for subsection fallback.

```mermaid
flowchart TD
    A["Source and syntax tree"] --> B["Validate configuration and tree ranges"]
    B --> C["Index UTF-8 byte prefixes and line offsets"]
    C --> D["Partition at syntax boundaries"]
    D --> E{"Oversized indivisible region?"}
    E -->|Yes| F["Text fallback with translated offsets"]
    E -->|No| G["Preserve syntax ranges"]
    F --> H["Group compatible adjacent ranges"]
    G --> H
    H --> I["Emit CodeChunk metadata and source slices"]
```

Complete independent symbols are kept separate where possible. Oversized classes split at member boundaries; oversized functions split at statement or block boundaries where supported. Small non-symbol ranges are grouped toward the target. Symbol ownership uses declaration-node identity rather than name equality. Qualified names such as AuthService.login preserve structural context. Adjacent leading comments may attach to declarations; trailing comments are excluded from that association heuristic. Original source slices retain whitespace, punctuation and line metadata. UTF-8 byte limits and UTF-16 slicing are separate; whitespace fallback preserves CRLF and surrogate boundaries. Overlap is used in oversized text-fallback regions rather than between independent complete symbols.

Limitations: metadata and comment association are heuristic, especially for anonymous or computed symbols. Traversal has a depth limit of 100 before text fallback; oversized fragments may lack complete syntactic context. Chunk parameters and retrieval quality have not been empirically evaluated. Embedding input enrichment is implemented independently; indexing integration remains planned. The standalone dispatcher now implements whole-file fallback for unsupported languages, parser failures and syntax chunking failures.

Verification: the initial syntax chunker suite reported 199 passing backend tests (18 new tests), typecheck, production build, strict test checking and diff check. After targeted corrections for CRLF, symbol ownership, comment association and whitespace traversal, the developer confirmed all tests passed; the updated exact count and individual check results were not supplied. Both supplied chunker implementations were statically reviewed, not independently executed.

### RAG common chunking dispatcher

`chunkFile(content, filePath, language, config = DEFAULT_CHUNKING_CONFIG): Promise<ChunkFileResult>` provides a single asynchronous entry point for the existing parser and synchronous chunkers. Configuration is validated before any parsing or empty-content return. Empty or whitespace-only input returns text strategy with no chunks and no fallback reason. Parser selection uses the file extension; the caller's language metadata is forwarded unchanged.

```mermaid
flowchart TD
    A["chunkFile"] --> B["Validate configuration"]
    B --> C{"Empty source?"}
    C -->|Yes| D["Empty text result"]
    C -->|No| E{"Supported extension?"}
    E -->|No| F["Whole-file text fallback"]
    E -->|Yes| G["parseSource"]
    G -->|Failure or syntax errors| F
    G -->|Valid tree| H["chunkSyntax"]
    H -->|Throws| F
    H -->|Success| I["Syntax result"]
    F --> J["Text result with fallback reason"]
```

The discriminated result union contains chunks and strategy (syntax or text). Syntax results declare fallbackReason?: never; text results may carry a ChunkingFallbackReason. Reasons reuse ParseFailureReason (unsupported_language, initialization_failed, grammar_load_failed, parsing_failed) and add syntax_errors and syntax_chunking_failed. Unexpected parser exceptions map to parsing_failed. Invalid configuration and text fallback errors propagate. No partial syntax output is combined with whole-file fallback output.

The createChunkDispatcher factory accepts optional parser and chunker dependency overrides for testing; the default chunkFile uses production implementations. Structured reasons provide safe diagnostics without logging source or raw exceptions. Syntax strategy can still include internal text-fallback fragments from oversized syntax regions. The dispatcher does not fetch files, generate embeddings or persist data.

Verification: 216 backend tests passed, including 12 dispatcher tests; typecheck, production build, strict checking of new tests and git diff --check passed, as reported by the developer. Dispatcher implementation and result types were statically reviewed; tests and barrel exports were not independently inspected or executed. Indexing integration and retrieval-quality evaluation remain pending.

### RAG embedding input enrichment

The pure synchronous `buildEmbeddingInput(chunk: CodeChunk): string` function in `embedding-input.ts` constructs a deterministic, provider-independent text representation for embedding generation.

```text
File: src/services/auth.service.ts
Language: typescript
Symbol: AuthService.validate
Symbol type: method

Source:
async validate(token: string) {
  return jwt.verify(token, this.secret);
}
```

File path and language are always included. Symbol name and symbol type are included independently when nonblank. The source is appended unchanged, preserving whitespace, Unicode and line endings; the original chunk is not mutated. Repository ID, chunk index, line numbers and byte size are excluded from embedding text but remain useful as separate metadata for filtering, identification and source references.

The intended persistence design stores original chunk content (subject to secret handling), metadata and the generated vector, rather than duplicating the enriched text. The enriched representation can be regenerated when needed. Its retrieval benefit has not been empirically evaluated. Provider-specific token limits, vector storage and indexing integration remain pending.

Verification: 223 backend tests passed, including 7 new enrichment tests; typecheck, production build, strict checking of new tests and git diff --check passed, as reported by the developer. The supplied function was statically reviewed; tests and barrel exports were not independently inspected or executed.

### RAG standalone embedding service

The asynchronous `generateEmbedding(text)` service uses native fetch and Gemini's `gemini-embedding-2:embedContent` REST endpoint, requesting 768 dimensions. The server-only `GEMINI_API_KEY` is sent in the request header. Empty input and missing credentials are rejected before requesting the provider. Valid input is preserved unchanged.

The dependency-injectable service returns a discriminated result, validates the response shape and exactly 768 finite numeric components with at least one nonzero component, and does not manually normalize. A 30-second timeout races the request and aborts it, including response parsing. Static error messages distinguish input, configuration, credential/access, rate-limit, timeout, network, provider and invalid-response failures; diagnostic logging excludes source, keys, vectors and raw provider bodies.

Verification: 236 backend tests passed, including 13 new tests, with zero failures or skips; TypeScript checks, build and git diff whitespace checks passed (developer-reported). Supplied service, types and constants were statically reviewed. Tests were not independently executed at this milestone; subsequent live verification is documented below.

Limitations: provider token-limit enforcement, retries, rate-limit scheduling, vector persistence and indexing integration remain pending. Reported account quotas are 100 RPM, 30,000 TPM and 1,000 RPD; actual consumption and batching behavior require verification. Use synthetic or reviewed non-sensitive fixtures until secret safeguards are implemented.

### RAG retrieval-specific embedding formatting

The standalone synchronous `retrieval-input.ts` module separates Gemini-specific retrieval formatting from provider-independent enrichment and embedding transport.

- `formatDocumentEmbeddingInput(chunk)` uses `title: {filePath} | text: {enrichedContent}`, reusing `buildEmbeddingInput` without mutating the chunk.
- `formatQueryEmbeddingInput(query)` uses `task: code retrieval | query: {query}`, rejects non-string or blank input with TypeError, and preserves valid query whitespace.
- Fixed formatting labels and separator are version-controlled in `GEMINI_RETRIEVAL_FORMAT`. The file path intentionally appears in both title and enriched content. Both formatted inputs are intended for the same 768-dimensional embedding model; no legacy taskType parameter is introduced.

Verification: 241 backend tests passed; TypeScript type-checking, build, strict checking of new tests and both Git whitespace checks passed (developer-reported). Supplied formatter and constants were statically reviewed. Tests and barrel exports were not independently inspected. No live request was made during formatter implementation; subsequent smoke-test results are documented below. Retrieval benchmarking and pipeline integration remain pending.

### Live Gemini embedding smoke test

The explicitly invoked `npm run verify:embeddings` script uses three synthetic TypeScript chunks and the question "How does the application validate authentication tokens?" with the existing document/query formatters and embedding service. Four sequential requests succeeded in the developer-reported run. Each returned 768 finite numeric components.

| Document | L2 norm | Cosine similarity | Rank |
| --- | ---: | ---: | ---: |
| src/auth/token.ts | 0.999999866933 | 0.748342222046 | 1 |
| src/utils/date.ts | 1.000000189964 | 0.551978890232 | 2 |
| src/cart/total.ts | 0.999999940360 | 0.524035787117 | 3 |

The query norm was 0.999999702131. All observed vectors were approximately unit-normalized and the relevant authentication chunk ranked first. The script stops on API failures, avoids printing keys and full vectors, and performs no database operations. The supplied script was statically reviewed; the live output was developer-reported, not independently reproduced.

This is a smoke test, not a retrieval-quality benchmark or proof of universal normalization. The fixture set is small and includes explicit semantic metadata. The script currently hardcodes dimensions and reports an unexpected ranking without failing the process; these are minor script limitations. Persistence, indexing and broader retrieval evaluation remain pending.

### RAG conservative token estimation

The pure synchronous `estimateTokenCount(text)` utility in `token-estimation.ts` uses Node.js `Buffer.byteLength(text, "utf8")`, budgeting one estimated token per UTF-8 byte. It rejects non-string inputs with TypeError, returns zero for empty strings and preserves input unchanged.

The intended batch planner will estimate the final formatted embedding input, including metadata and retrieval instructions. This dependency-free heuristic is not an exact Gemini tokenizer or a guaranteed upper bound; it may underutilize quotas and requires calibration. Standalone estimated-token batch planning and rate limiting are implemented; provider token-limit enforcement and execution scheduling remain pending.

Verification: 248 backend tests passed, including seven new tests; TypeScript checks, build, strict checking of new tests and Git whitespace checks passed (developer-reported). The supplied estimator was statically reviewed; tests and barrel exports were not independently inspected.

### RAG embedding preparation orchestration

`prepareRepositoryEmbeddings()` flattens successfully processed files in their original file and chunk order, validates matching chunk/input array lengths, and assigns operation-local global input indexes. A Map associates each index with its original file metadata and CodeChunk. The existing batch planner supplies batches and rejected inputs; rejected inputs retain their original source, reason and token estimate when available.

The preparation stage does not mutate inputs, execute embedding requests or persist vectors. Source metadata and chunks are retained by reference rather than cloned. Global indexes are temporary, not persistent identifiers.

Seven new tests cover ordering, mapping, rejection attribution, batch boundaries, mismatched lengths, empty input, Unicode and immutability. All tests passed (developer-reported; exact total unconfirmed).

### RAG token-aware embedding batch planning

The pure synchronous `planEmbeddingBatches(inputs, config)` utility in `batch-planning.ts` groups already formatted inputs using the conservative UTF-8 byte estimator. Default application budgets are 8,000 estimated tokens per input, 10,000 per batch and 20 inputs per batch; these are not verified provider limits.

Configuration values must be positive safe integers. Greedy sequential planning preserves original input indexes, order and text, allows exact budget boundaries and never emits empty batches. Invalid or oversized inputs are recorded with structured rejection reasons while planning continues. Remaining-capacity comparisons avoid unsafe integer addition. Complexity is O(n + B) time for n inputs and B total text size, with O(n) output records.

The planner does not truncate, rechunk, execute requests, schedule quotas or persist vectors. Oversized inputs require later orchestration handling. Estimated tokens are not exact provider token counts.

Verification: 259 backend tests passed, including 11 new tests; TypeScript checks, build, strict checking of new tests and Git whitespace checks passed (developer-reported). Supplied planner, types and constants were statically reviewed; tests and barrel exports were not independently inspected.

### RAG standalone embedding rate limiting

`createEmbeddingRateLimiter({ config, clock })` in `rate-limiting.ts` exposes synchronous `tryReserve({ requestCount, estimatedTokens, category })`. It uses weighted sliding windows with application budgets of 80 request units/minute, 24,000 estimated tokens/minute and 800 request units per rolling 24 hours. Indexing is capped at 20,000 estimated tokens/minute, reserving 4,000 for queries. Both categories share total token and request limits. Request units are caller-supplied, not inferred from HTTP batches.

The default monotonic clock uses floored `performance.now()`; injected clocks support deterministic tests. Expired reservations are removed, exact boundaries are accepted, and successful checks reserve capacity synchronously within one process. Permanent capacity violations identify the constraint, requested amount and limit. Temporary failures return the maximum required expiration delay across applicable constraints, assuming no intervening reservations. Failed attempts do not consume capacity. Time and space are O(m + d) for active minute and daily reservation records.

Limitations: process-local state is lost on restart and not shared across instances; rolling daily policy may differ from provider reset rules. Reserved tokens do not guarantee query scheduling priority or request capacity. Provider quota accounting and token estimates require verification. No API integration, waiting, queues or retries yet. Track deployment-safe quota management under [#17](https://github.com/PANKAJGUSAIN/AI101/issues/17).

Verification: 275 backend tests passed (baseline 274 before API simplification), TypeScript checks, build, strict checking of updated tests and Git whitespace checks passed (developer-reported). Implementation, types and constants statically reviewed; tests not independently executed.

### RAG synchronous batch embedding smoke test

Run `npm run verify:batch-embeddings` to execute `src/scripts/verify-batch-embeddings.ts`. The script sends three independently formatted synthetic TypeScript documents (authentication, cart totals and date formatting) in one HTTP POST to `gemini-embedding-2:batchEmbedContents`, using per-request `embedContentConfig.outputDimensionality` of 768. It validates response count, dimensions, finite numeric components and nonzero vectors, with a 30-second abort signal, sanitized errors and nonzero exit status on failure.

Developer-reported live result: HTTP 200, three vectors of 768 dimensions each, verification passed. Reported response-header latency was 878.14 ms (excludes body parsing). This establishes synchronous batch compatibility for the tested model/account and payload, not general latency, input-output ordering or quota accounting. Script statically reviewed; live execution not independently repeated. Model, dimensions and timeout are hardcoded in the smoke script; production code should reuse shared configuration.

The extended smoke test generates individual embeddings for the same three formatted inputs, validates all vectors, and compares every batch vector against every individual vector using scaled cosine similarity. Incorrect or exactly tied highest matches cause a nonzero exit status.

Developer-reported second live run: HTTP 200, response-header latency 865.36 ms, three 768-dimensional vectors. Similarity matrix (rows batch, columns individual; authentication, cart, date):

| Batch input | Authentication | Cart | Date |
|---|---:|---:|---:|
| Authentication | 1.000000000000 | 0.669823900477 | 0.689360012035 |
| Cart | 0.669823900477 | 1.000000000000 | 0.687052819950 |
| Date | 0.689360012035 | 0.687052819950 | 1.000000000000 |

All three positional matches were uniquely highest. This is empirical ordering evidence for the tested fixtures, not a formal provider ordering guarantee. Exact floating-point tie detection does not detect near-ties. The updated script was statically reviewed; live execution was not independently repeated. Quota accounting remains unverified.

### RAG repository embedding execution orchestration

`executeRepositoryEmbeddings(preparation)` uses a lazily initialized process-wide scheduler, operation-specific batch IDs and event subscriptions to map completed vectors to their original file and chunk metadata. Expected batch IDs are registered before enqueueing; deferred events are nonterminal. Successful vectors, terminal failures and preparation rejections are returned separately in input-index order. Completed mappings are validated for exact index coverage and valid embedding vectors before accepting a batch. Operations unsubscribe on settlement without stopping the shared scheduler.

Ten new tests cover mapping, partial failures, malformed results, duplicate events, scheduler sharing, concurrent operations, empty plans, cleanup and real scheduler retry behavior. Commit 3dac5ba4c50deb80ea1abdd0ebd1fdd99d401eac inspected; all tests passed (developer-reported, exact total unconfirmed). Tests were not independently executed. Terminal scheduler retention, durable recovery, validation of rejected-input mappings and persistence remain pending.

### RAG scheduler status notifications

The scheduler exposes `subscribe(listener)`, returning an idempotent unsubscribe function. Subscribers receive detached snapshots after pending, running, deferred, completed and failed transitions. Registration does not replay existing state. A notification queue preserves event delivery order during re-entrant calls, and subscriber exceptions and rejected promises are isolated with sanitized logging. Asynchronous subscriber work is not awaited; synchronous work can still block scheduling.

Eight new tests cover notification transitions, retries, subscription lifecycle, error and snapshot isolation, and re-entrant delivery. All tests passed (developer-reported; exact total unconfirmed). Scheduler state and notifications remain in memory, with no persistence or durable delivery guarantees.

### RAG in-memory embedding scheduler

`createEmbeddingScheduler(options?)` exposes enqueue, getBatch, getBatches, start and stop. One indexing worker executes eligible batches in insertion order, skipping deferred work. Query execution remains independent through the shared rate limiter. Batch states are pending, running, deferred, completed and failed; duplicate IDs are rejected and snapshots protect input and result state.

Provider retries are tracked separately from pending retry intentions; local quota denials do not consume retries. A single wake-up timer targets the earliest eligible batch, with long delays split into safe timer intervals. Unrepresentable deadlines terminate with scheduling_overflow while preserving failure details. Zero delays yield for at least one millisecond. Stop clears timers and allows active work to settle; restart resumes eligible work.

Limitations: process-local state, indefinite retention of terminal batches and vectors, wall-clock adjustments, and provider invocation inferred from execution outcomes. Durable recovery, bounded retention and repository indexing integration remain pending.

Verification: 346 backend tests passed including 20 scheduler tests, typecheck, build, strict test typechecking, lint and whitespace checks (developer-reported). Scheduler and alias cleanup statically reviewed in cb2ff3b47606cec1b406307e04b607d932b67cff and 1517d1f02f38ca7303a2c3a914ddb5325d7835ca. Tests not independently executed.

### RAG standalone embedding retry policy

`retry-policy.ts` exposes `createEmbeddingRetryPolicy(options?)` with a `decide(failure, retriesUsed)` method. Defaults are three retries (four provider attempts), a 1,000 ms base delay and a 30,000 ms exponential backoff cap. Configuration and retry counts are validated as safe integers; an injectable random source supports deterministic tests.

The policy retries rate limits, network errors, timeouts and provider failures with original HTTP status 500, 502, 503 or 504. Other provider failures stop. Local temporary quota denials return the limiter's delay independently of provider retry counts; permanent capacity rejections stop for caller handling. Decisions preserve original failure details.

Capped exponential growth avoids overflow, and full jitter samples an integer delay below the calculated backoff. Valid provider Retry-After delays act as a minimum even above the backoff cap. The policy performs no transport, timers, waiting or quota reservations. Scheduling must handle delays exceeding the Node.js timer limit safely and count actual provider retries rather than local deferrals.

Verification: 326 backend tests passed (developer-reported), including ten new retry policy tests. Implementation and tests statically reviewed in commit 8267b617f39ebc76ece41a97593165bffabf7f25; tests not independently executed.

### RAG provider error metadata

Single-input and batch embedding failures preserve optional `providerStatusCode` and `retryAfterMs` fields for unsuccessful provider HTTP responses without changing existing application status mappings, failure reasons or sanitized messages. The shared `provider-metadata.ts` helper parses nonnegative integer seconds and HTTP-date values (including obsolete formats), preserves zero, clamps past dates to zero and ignores malformed or unsafe delays. RFC 850 two-digit year rollover compares complete timestamps at the 50-year boundary. Raw provider bodies and headers are not exposed. Execution propagates metadata unchanged.

Verification: 316 backend tests passed (developer-reported), including the rollover regression. Changes statically reviewed in commits 5efe722f4c424833e7587aae12927f7d4d087fcb and 885448ad4c810eeceffaa7e12821e8866800247d. Tests not independently executed. Retry decisions are implemented in the standalone retry policy; scheduling and actual retry execution remain pending.

### RAG rate-limited embedding execution

`embedding-execution.ts` exposes `createEmbeddingExecutionService`, `executeBatchEmbedding` and `executeQueryEmbedding`. The default execution functions share one process-local weighted sliding-window limiter. Factory instances support injected dependencies for testing.

Batch execution validates and snapshots inputs before reservation, charges one request per input and uses the recomputed estimated token total. Query execution validates nonblank formatted text and enforces the configured per-input estimated token budget (8,000 by default) before reserving one request. Both preserve provider results and distinguish local temporary deferrals and permanent capacity rejections from provider failures. A successful reservation permits exactly one provider attempt; failures do not refund quota. No automatic waiting or retries are implemented.

Provider batch quota accounting remains unverified; counting each input separately is a conservative application policy. Limiter state is process-local, and scheduling, persistence and repository indexing integration remain pending.

Verification: 308 backend tests passed, type-checking, build and strict checking of updated tests passed (developer-reported). Implementation and tests statically reviewed in commits 75fc3bd204f956f2166afeb0fa6aab45db22c957 and 1910e498b3fc9a351c1d2f2448f0865b989264d5; tests not independently executed. Git whitespace verification was not reported for this milestone.

### RAG standalone synchronous batch embedding service

`batch-embedding.ts` exposes `createBatchEmbeddingService(overrides?)` and `generateBatchEmbeddings(batch)`. It shares the single-input service's dependencies, failure messages and vector validator, and uses the synchronous Gemini batch endpoint with the same model, 768 dimensions and 30-second timeout.

Before transport it validates nonempty batches, unique nonnegative safe integer indexes, formatted text, recomputed UTF-8 token estimates, exact totals and application budgets (8,000 estimated tokens per input, 10,000 per batch, 20 inputs per batch by default). Invalid inputs or configuration fail before transport. A local snapshot of input indexes and text is used for request construction, response count validation and positional mapping, preventing caller mutations during asynchronous transport from corrupting associations.

Success returns indexed embeddings in submission order. The entire response is rejected if the count or any vector is invalid. Timeout handling covers fetch and successful response body consumption; diagnostics are sanitized. Positional mapping relies on the empirical smoke test rather than a verified formal ordering contract. Provider quota accounting, retries, persistence and indexing orchestration remain pending. Rate limiter integration is provided by the separate embedding execution service.

Verification: developer-reported 295 passing backend tests, TypeScript checks, build, strict checking of updated tests and Git whitespace checks. The original implementation and tests were reviewed from commit a5d92fb4b927f5af96c6e33b4409e2fc20de1b82; the corrected snapshot implementation was reviewed from shared source. Regression test results were reported, not independently executed or reviewed. The snapshot correction was not yet pushed at the time of verification.

### Planned hybrid retrieval evaluation

Start with semantic retrieval. Evaluate combining vector similarity with lexical search for exact identifiers, file paths and error strings after the baseline is implemented. Compare retrieval quality, latency and resource usage before adopting a fusion strategy. Tracked in [issue #23](https://github.com/PANKAJGUSAIN/AI101/issues/23). No hybrid retrieval implementation exists yet.

### Planned incremental indexing

Repository refresh and SHA-based incremental indexing are future improvements, not implemented features. Compare the latest repository tree against the stored snapshot using file paths and blob SHAs:

- Unchanged path and SHA: reuse compatible, successfully indexed chunks and embeddings.
- Modified SHA: regenerate chunks and embeddings for the affected file.
- New file: apply eligibility and budget policies before indexing.
- Deleted file: remove its searchable chunks and embeddings.
- Renamed file: reevaluate enrichment and embeddings because the file path is part of the embedding input, even if the blob SHA is unchanged.

Reuse also depends on compatible chunking configuration, enrichment format, embedding model/version, output dimensions and preprocessing policies. A matching SHA alone is insufficient. Track indexing completion and configuration identity, and ensure refresh does not expose stale or partially replaced chunks. Refresh orchestration, invalidation and atomic replacement policies remain to be designed.

## Repository initialization

1. Validate and normalize the HTTPS GitHub repository URL on the backend.
2. Generate a UUID and insert an initial repository record into PostgreSQL.
3. Pass the inserted record directly to initialization scheduled with `setImmediate()` and return HTTP 202 with the repository ID.
4. Fetch repository metadata, default branch tree SHA and recursive tree entries.
5. Build a nested directory structure from the flat tree.
6. Persist the storing_repository stage at 95%, insert flat tree entries in batches, then persist completion at 100% before the frontend opens the workspace.

| Stage | Progress | Persistence |
| --- | --- | --- |
| fetching_metadata | 50% | Database |
| fetching_tree_sha | 70% | Database |
| fetching_file_tree | 80% | Database |
| building_file_tree | 90% | Database metadata; flat entries retained only in the initialization call |
| storing_repository | 95% | Database metadata; tree entries inserted in batches |
| completed | 100% | Database |

Truncated GitHub tree responses are rejected rather than presented as complete.

## API

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Health check |
| POST | `/api/repositories` | Validate URL and start initialization |
| GET | `/api/repositories/:repositoryId/status` | Poll initialization progress and retrieve completed tree |
| POST | `/api/repositories/:repositoryId/files` | Retrieve selected source files |

Initialization request: `{ "repositoryUrl": "https://github.com/owner/repository" }`. Successful creation returns HTTP 202 with `{ "repositoryId": "..." }`.

File requests contain a `files` array of objects with `repositoryId` and `path`. The backend looks up selected paths in Supabase, retrieves GitHub blobs by SHA and decodes Base64 content as UTF-8. The frontend temporarily caches opened files in memory.

## Database design

### repositories

| Column | Type | Purpose |
| --- | --- | --- |
| repository_id | uuid | Primary key |
| owner | text | GitHub owner |
| name | text | Repository name |
| repository_url | text | Normalized URL |
| created_at | timestamptz | Creation time |
| status | text | initializing, completed or failed |
| current_stage | text | Initialization stage |
| progress | integer | Progress percentage |
| repository_metadata | jsonb | GitHub metadata |
| tree_sha | text | Root tree SHA |
| tree_truncated | boolean | Incomplete tree indicator |
| error | text | Failure message |

### repository_files

Table created; batch insertion helper integrated into initialization. Successful persistence verified against the live database.

| Column | Type | Purpose |
| --- | --- | --- |
| file_id | uuid | Primary key |
| repository_id | uuid | Foreign key to repositories, cascade delete |
| path | text | Relative repository path |
| type | text | blob or tree |
| sha | text | GitHub object SHA |
| size | bigint | Optional size in bytes |
| created_at | timestamptz | Creation time |

The pair `(repository_id, path)` is unique. This table stores tree entries, not source contents or embeddings. Row-level security is enabled on both tables; the backend uses a server-only secret key.

## Repository persistence

- `insertRepository()` inserts the initial record and verifies the returned ID.
- `updateRepository()` updates mutable processing fields, filters by repository ID and verifies the returned ID.
- `insertRepositoryFiles()` maps flat tree entries into database rows and inserts sequential batches of 500. Empty arrays succeed without a database request. On failure, it stops and attempts repository-specific cleanup, logs safe diagnostics, and returns false.
- The global `repositories` Map, `storeRepository()` and `getRepositoryById()` have been removed, including imports and barrel exports, as reported by the developer.
- The dedicated initialization module uses local `current` state and `advance()` / `fail()` helpers to preserve the last acknowledged record.
- If persistence fails, initialization stops and a failed status is attempted once using the last acknowledged state. If that write also fails, the actual database state may be uncertain.

Identity fields are not updated during initialization. Flat and nested trees are not included in the repositories table payload.

Successful initialization persists completion only after file insertion. Database-backed storage preserves frontend polling and file browsing. Both status and file content reads now use PostgreSQL. Active initialization uses local state; no global repository storage is required.

### Local initialization state and failure handling

The dedicated initialization module extracts initialization into `initialization.ts`. Each invocation retains a local `current` record; `advance()` changes it only after an acknowledged database update. On failure, `fail()` attempts to persist a failed status based on that record. Failed failure-status writes are logged.

Local variables belong to each active initialization, not to every HTTP request. Concurrent initializations have independent state. Temporary directory and path lookup Maps remain useful; they are not persistent repository storage. Local state becomes eligible for garbage collection when no references remain.

## Database-backed read operations

### Database-backed status reads

`getRepositoryFromDatabase()` selects metadata and status by repository UUID using `maybeSingle()`, distinguishing missing records (404) from read or validation failures (500). Database rows are validated at runtime and mapped from snake_case to camelCase. The status service validates UUIDs (400 for invalid input) and normalizes them to lowercase.

`getRepositoryFilesFromDatabase()` reads flat entries ordered by path in inclusive offset ranges of 500, validates each row and maps nullable size to an optional property. A short page ends retrieval; any page failure discards partial results and returns a safe error without changing stored status.

The asynchronous status controller awaits the service. Initializing and failed repositories return status without reading file rows. Completed repositories retrieve all flat entries and reuse `buildRepositoryTree()` to reconstruct directories and files from their paths, without calling GitHub. The builder uses a temporary directory lookup keyed by full path to attach nodes to parents. The frontend response contract is unchanged.

### Database-backed file content reads

The file content service validates and normalizes the repository UUID, validates the request body, reads repository metadata from PostgreSQL and requires completed status (409 otherwise).

`getRepositoryFilesByPaths()` deduplicates paths and queries only matching entries using repository ID equality and a path IN filter. Sequential batches contain up to 50 unique paths. The composite unique constraint on (repository_id, path) supports targeted lookups. Returned entries are runtime-validated; missing paths are not database errors. Any failed batch discards accumulated results and returns HTTP 500. Special-character filter escaping is SDK-dependent.

```mermaid
sequenceDiagram
    participant F as Frontend
    participant B as Repository service
    participant D as PostgreSQL
    participant G as GitHub API
    F->>B: POST selected files
    B->>D: Read repository metadata
    B->>B: Require completed status
    B->>D: Query matching paths in batches
    D-->>B: Matching entries
    B->>B: Build temporary path-to-entry Map
    loop Concurrent file retrieval
        alt Matching blob
            B->>G: Fetch blob by SHA
            G-->>B: Content or error
        else Missing path or directory
            B->>B: Individual file error
        end
    end
    B-->>F: HTTP 200 with ordered per-file results
```

The temporary lookup Map avoids repeated linear searches and is not persistent storage. A worker pool bounds file retrieval to five concurrent operations per request and writes results at their original indices to preserve input order. Missing paths, directories and GitHub failures produce individual failure results; database failures produce request-level errors. The existing frontend response contract is preserved. Source contents remain on-demand rather than stored in PostgreSQL.

## Shared backend infrastructure

The shared infrastructure consolidates GitHub requests and failure results, extract initialization orchestration, centralize UUID normalization, validation, database row parsing, stage progress and configuration. The GitHub client uses a 30-second abort signal for requests and response-body consumption, distinguishes permission failures from rate limits using status, headers and response messages, and avoids logging raw provider details. Database diagnostics use safe error codes. The Express error handler avoids logging raw exceptions, but loses original diagnostic context; structured sanitized logging and request correlation remain TODOs.

## Environment

Backend environment variables:

```dotenv
PORT=5000
FRONTEND_URL=http://localhost:5173
SUPABASE_URL=<project-url>
SUPABASE_SECRET_KEY=<server-only-secret>
```

Never commit `.env` or expose the secret key to the frontend. The frontend runs locally on port 5173. Use the existing package scripts to start the applications.

### RAG vector persistence

The `repository_chunks` table stores source chunks, line and symbol metadata, file foreign keys, embedding model and 768-dimensional pgvector embeddings. RLS is enabled and direct anonymous/authenticated access is revoked. `persistRepositoryChunks` validates inputs and UTF-8 sizes, resolves file IDs using repository-scoped batched lookups with SHA and repository identity checks, and upserts by `(file_id, chunk_index)`. It reports confirmed writes and failures separately. Batch writes are not atomic across the operation; ambiguous responses, stale chunks and reindexing reconciliation remain deferred. Unexpected response rows are logged and skipped. Live vector insertion and retrieval are not yet verified.

## Testing and verification

The backend GitHub Actions workflow runs on every pull request targeting `main`
and on pushes to `main` when backend files or its workflow change. It installs
from the lockfile, audits dependencies for high/critical vulnerabilities, lints,
type-checks, runs the test suite, builds the application and checks the compiled
server's health endpoint. The database tests use mocks; live verification remains
separate and requires authorized credentials.

Parser milestone developer-reported results: **181 backend tests passed**, `npm run typecheck`, `npm run build` and strict TypeScript checking of new tests passed. Coverage includes real grammar parsing, ABI compatibility, concurrent initialization, retry, cleanup, Unicode offsets, compiled WASM loading and UTF-8-safe text chunking, separator hierarchy, overlap, source coverage, line metadata, configuration validation, file filtering, prioritization (including documentation scoring), greedy budget selection, raw-byte content validation, blob retrieval, GitHub timeout/rate-limit classification, ordered bounded concurrency and persistence failure handling. The supplied functions and committed backend refactoring were statically reviewed; the latest types, barrel exports and test files were not all independently inspected, and the automated suite was not independently executed.

Latest vector persistence milestone: **412 backend tests passed**, typecheck, build, lint, strict test typechecking and `git diff --check` passed (developer-reported; database tests mocked, not independently rerun).

Latest file processing milestone: **363 backend tests passed** (developer-reported). At the preceding 315-test milestone, type-checking, build, strict checking of related tests and Git whitespace checks also passed (developer-reported).

### Background indexing and SSE

Repository initialization completes independently of background RAG indexing. Indexing claims and stage updates are persisted before publishing repository-scoped in-process events. `GET /api/repositories/:repositoryId/indexing/events` delivers the current indexing state and subsequent `indexing-status` events, with heartbeat comments and terminal-state connection cleanup. The React workspace uses native EventSource and preserves file browsing during indexing. Reconnection reads the latest persisted state; durable event replay and multi-instance delivery are not implemented.

A read-only database check confirmed completed indexing of Javascript-Prep: 15 indexed files, 16 chunks, 768-dimensional vectors using gemini-embedding-2. The developer subsequently reported successful live SSE integration testing, including refresh and terminal connection closure. The latest error-handling correction and automated tests were not independently verified.

### Live verification

The developer reported completing end-to-end testing. A read-only database check confirmed PANKAJGUSAIN/AI101 at completed / completed / 100%, metadata and tree SHA present, no truncation and no error. The associated repository_files rows numbered 245 (186 blobs and 59 directories). The count has not been independently compared with the original GitHub response. Automated tests and failure paths have not been independently verified.

The developer reported successful status API end-to-end testing, including backend restart and retrieval of the completed nested tree using the same repository ID. The dashboard Max Rows setting was reported as 1,000. These checks were not independently repeated. Live multi-page retrieval was not demonstrated because the available dataset had fewer than 500 rows.

The global repository Map has been removed. Completed repository reads use durable database records. Active initialization state is lost on process termination; removing the Map does not provide durable job recovery. `setImmediate()` is not a durable background job mechanism for serverless deployment. GitHub rate limits and large repositories must be considered.

The developer reported passing targeted lookup type-checking and unit tests, including special-character cases, and successful file content integration. Static review covered the supplied store and service functions. Live special-character serialization, restart-specific file retrieval and failure-path tests have not been independently verified.

### Restart and failure-path verification

repositories.test.ts covers initial and intermediate persistence failures, fallback failures, GitHub and truncation failures, file insertion failures, final completion failures and concurrent initialization. repository-file-content.test.ts exercises both HTTP APIs in a fresh backend process with mocked database and GitHub responses. These results have not been independently reproduced. The developer subsequently confirmed all eight live restart checklist steps passed: analyze a repository, open source content, retain its ID, restart the backend, refresh the existing workspace, reload its directory tree and fetch source content again without reinitialization. This live verification was developer-reported, not independently reproduced.

## Known limitations and tracked improvements

GitHub issues track deferred improvements, not planned core features. See the [open backlog](https://github.com/PANKAJGUSAIN/AI101/issues?q=is%3Aissue+is%3Aopen).

### Repository reads and recovery

- The last acknowledged record is not necessarily the actual database state after an ambiguous network failure; a write may have committed before its response was lost. Design reconciliation and durable recovery before deployment.

- Targeted lookup batches of 50 bound path count, not encoded URL length. Test unusually long paths and actual PostgREST serialization of quotes, backslashes and other reserved characters against the installed SDK; consider a byte-aware limit or alternative query mechanism.
- Per-request concurrency is bounded to five. Global concurrency, request-size limits and blob deduplication remain TODOs.
- Live restart retrieval of completed repositories and file contents has passed (developer-reported); interrupted initialization recovery remains unverified.

- Page size 500 assumes the Data API row limit remains at least 500; the reported setting is 1,000.
- Offset pagination assumes stable entries during retrieval; large offsets can be expensive. All entries are accumulated in backend memory before tree construction.
- Completed status requests rebuild the tree each time. Evaluate cursor pagination, caching and lazy directory loading for large repositories.
- If both an initialization write and its failure-status write fail, the database-backed status endpoint may continue reporting initializing. Add durable recovery and bounded frontend polling.
- Verify asynchronous controller error forwarding and add safe metadata lookup diagnostics.

### Persistence and atomicity

- Cleanup is best effort, not an atomic rollback. Failed cleanup or ambiguous network outcomes may leave partial rows.
- The helper assumes a new repository ID and a single initialization writer. Re-indexing and concurrent writes need a safer strategy before reuse.
- Current integration: insert all tree entries at 95%, then persist completion at 100% only after successful insertion. These are separate database operations; a failed final status update can leave stored files with a failed or initializing repository. The existing helper attempts to persist failure, but database unavailability can prevent that too.
- TODO: evaluate a PostgreSQL transaction (for example, a database function) to make file persistence and completion atomic, and design recovery for ambiguous commits.
- TODO: verify batch insertion, cleanup failures, empty trees and final status update failures with tests and database checks.
- TODO: evaluate persistent frontend file caching (IndexedDB) and cache eviction when needed.

### Deferred improvement tracker

| Issue | Scope |
| --- | --- |
| [#1](https://github.com/PANKAJGUSAIN/AI101/issues/1) | Durable initialization and crash recovery |
| [#2](https://github.com/PANKAJGUSAIN/AI101/issues/2) | Atomic file persistence and completion |
| [#3](https://github.com/PANKAJGUSAIN/AI101/issues/3) | Bound frontend initialization polling |
| [#4](https://github.com/PANKAJGUSAIN/AI101/issues/4) | Long paths and reserved characters |
| [#5](https://github.com/PANKAJGUSAIN/AI101/issues/5) | Global concurrency and GitHub quotas |
| [#6](https://github.com/PANKAJGUSAIN/AI101/issues/6) | Scale tree reads and reconstruction |
| [#7](https://github.com/PANKAJGUSAIN/AI101/issues/7) | Error handling and safe diagnostics |
| [#8](https://github.com/PANKAJGUSAIN/AI101/issues/8) | Live persistence integration tests |
| [#9](https://github.com/PANKAJGUSAIN/AI101/issues/9) | Persistent frontend cache |
| [#10](https://github.com/PANKAJGUSAIN/AI101/issues/10) | Truncated repository trees |
| [#13](https://github.com/PANKAJGUSAIN/AI101/issues/13) | Secret detection and redaction |
| [#14](https://github.com/PANKAJGUSAIN/AI101/issues/14) | Manifest filtering alignment |
| [#15](https://github.com/PANKAJGUSAIN/AI101/issues/15) | Nested monorepo entry points |
| [#16](https://github.com/PANKAJGUSAIN/AI101/issues/16) | Ranking and retrieval evaluation |
| [#17](https://github.com/PANKAJGUSAIN/AI101/issues/17) | Free-tier indexing budgets |
| [#18](https://github.com/PANKAJGUSAIN/AI101/issues/18) | Resumable indexing and embedding deduplication |
| [#19](https://github.com/PANKAJGUSAIN/AI101/issues/19) | Prompt injection defenses |
| [#20](https://github.com/PANKAJGUSAIN/AI101/issues/20) | Generated and binary content detection |
| [#21](https://github.com/PANKAJGUSAIN/AI101/issues/21) | Additional encodings |

Secret handling and prompt injection safeguards must be addressed before exposing arbitrary repository content to live external embedding and generation workflows. Until then, use synthetic or reviewed non-sensitive fixtures. Heuristic secret detection cannot guarantee complete sanitization.

## Roadmap

- [x] Validate repository URL and retrieve GitHub metadata
- [x] Fetch and build repository tree
- [x] Browse files and retrieve source content
- [x] Connect PostgreSQL and create tables
- [x] Persist initial record and initialization updates
- [x] Implement batch insertion helper for repository_files (static review only)
- [x] Integrate flat tree persistence in repository_files and verify successful database writes
- [x] Persist final completion after successful tree storage
- [ ] Evaluate atomic persistence and recovery for failed initialization
- [x] Implement metadata and paginated flat-tree database reads
- [x] Migrate status API and verify restart recovery (developer-reported)
- [x] Migrate file content lookup to database (developer-reported working; static review)
- [x] Remove global repository storage
- [x] Verify live restart after Map removal (developer-reported)
- [ ] Redesign durable initialization recovery
- [x] Implement standalone RAG file eligibility filtering
- [x] Implement standalone RAG file prioritization
- [x] Implement standalone indexing budget selection and metadata-based file-size limits
- [x] Compose file preparation orchestration
- [x] Implement standalone raw-byte content validation
- [x] Implement shared raw-byte GitHub blob retrieval
- [x] Compose single-file retrieval, validation, chunking and embedding input formatting
- [x] Compose repository-wide processing with bounded groups and actual aggregate byte budgets
- [ ] Integrate hybrid indexing
- [x] Define chunk types and byte-based configuration
- [x] Implement standalone UTF-8-safe text chunking
- [x] Implement standalone WebAssembly Tree-sitter parser
- [x] Implement standalone Tree-sitter syntax-aware chunking for JavaScript and TypeScript
- [x] Implement standalone common dispatcher for syntax-aware and text fallback strategies
- [x] Construct enriched embedding inputs
- [x] Implement standalone single-input embedding generation (mock-tested)
- [x] Implement standalone retrieval-specific embedding formatting
- [x] Verify live embedding API with synthetic fixtures
- [x] Implement standalone conservative token estimation
- [x] Implement standalone token-aware batch planning
- [x] Implement standalone weighted sliding-window rate limiting
- [x] Implement standalone synchronous batch API execution
- [x] Integrate quota management into standalone embedding execution
- [x] Preserve provider error status and Retry-After metadata
- [x] Implement standalone embedding retry policy
- [x] Implement standalone in-memory embedding scheduling and retry execution
- [x] Add event-driven scheduler status notifications
- [x] Integrate scheduling into repository indexing
- [x] Prepare repository embedding batches and map global input indexes to source chunks
- [x] Execute repository embedding batches through the shared scheduler and map terminal results
- [x] Implement vector persistence (mock-tested)
- [x] Integrate background RAG indexing with repository initialization and independent indexing status
- [x] Verify live vector persistence using reviewed non-sensitive content
- [x] Integrate live indexing progress via SSE (developer-reported live verification)
- [ ] Implement similarity retrieval and context construction
- [ ] Integrate Gemini-backed grounded responses
- [ ] Verify end-to-end RAG behavior and safety prerequisites
- [ ] Implement deployment-safe initialization and deploy the application

Planned hosting: GitHub Pages for the frontend and Vercel for the backend, subject to deployment validation.

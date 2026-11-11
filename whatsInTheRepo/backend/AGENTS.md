# Backend development rules

Apply these rules to all changes under `whatsInTheRepo/backend/`. Before editing, inspect the affected service, its callers and tests. Preserve HTTP status codes, response shapes and frontend behavior unless the task explicitly changes the contract.

## Project layout

- `src/app.ts` configures Express middleware and mounts route modules.
- `src/server.ts` starts the HTTP server using the environment configuration.
- `src/routes/` maps HTTP methods and paths to controller functions.
- `src/controllers/` handles requests, invokes services, and formats HTTP responses.
- `src/services/` contains feature and integration logic.
- `src/middleware/` contains application-wide request and error middleware.
- `src/types/` contains types shared across features.

## Service module layout

Put feature-specific service code in a directory under `src/services/`. Use:

- `service.ts` for the feature's business logic and endpoint-specific response mapping.
- `helper.ts` for small validation, mapping, or result-construction helpers used by that service.
- `types.ts` for types private to that service.
- `index.ts` as the public export surface used by controllers or other services.

Keep `health.service.ts` standalone. Keep routes thin. Controllers translate typed service results into HTTP responses. Services must stay independent of Express.

## Reuse and validation

- Search for existing helpers before adding new ones. Keep feature-specific logic in its module. Use `src/utils/validation.ts` for shared guards such as `isRecord`.
- Use `normalizeRepositoryId` from `repositories/helper.ts` to validate and canonicalize incoming UUIDs. Validate external payloads and database rows at runtime.
- Keep shared messages, limits and progress values in the owning module's `constants.ts`. Reference the named constants from callers.

## GitHub and error handling

- Route GitHub requests through `requestGitHub` in `github/client.ts`. Keep headers, API version and the 30-second timeout in `GITHUB_API`. Apply the timeout through response body parsing.
- Use `githubFailure` for typed failures. Treat 429 as rate limiting. For 403, check rate-limit headers and the provider message before classifying it as a rate limit. Preserve access-denied errors otherwise.
- Handle operational failures explicitly. Log once at the layer with useful context, using safe fields such as repository ID, stage, offset, HTTP status or validated database code. Never log raw exceptions, credentials, request bodies, file contents or provider payloads. Return safe messages to callers.

## Repository workflow

- Keep orchestration in `repositories/initialization.ts`. Return a repository ID only after the initial insert succeeds. Keep asynchronous state local to each initialization. Use `initializationStage`, `advance` and `fail` for transitions. Stop on failed persistence and preserve the last acknowledged state.
- Keep Supabase access in `repositories/store.ts`. Persist the storing stage (95%) before inserting files, clean up partial inserts on failure and mark completion only after successful storage.
- Reuse `parseFileRows` for both read paths. Keep insertion batches independent of 500-row read pages. Look up at most 50 unique paths per batch. Lookups must neither change status nor fetch GitHub contents.
- Read metadata and file entries from Supabase. In `repositories/file-content.ts`, bound concurrent downloads with `MAX_CONCURRENT_FILE_FETCHES` (currently five per request). Preserve selection order, duplicates and individual file errors.

## RAG

Group RAG changes by responsibility in `files/`, `chunking/`, `embeddings/` or `execution/`. Keep types, constants and explicit public exports in the owning folder. Keep the root `rag/index.ts` limited to re-exports. Inside RAG, import directly from the owning module to avoid cycles through the root.

- Create a subfolder only for a distinct responsibility with meaningful types of its own. Keep simple helpers and utilities that reuse existing types as standalone files. Avoid empty files and unnecessary nesting.
- Put contracts shared across sibling features in the nearest service-level `types.ts` (for example, `files/types.ts` or `embeddings/types.ts`). Import them with `import type`. Keep feature-specific options and results local.
- Put feature types in `types.ts` and defaults in `constants.ts` when needed. Use `index.ts` only for public exports. Preserve the existing public API during moves.
- Under `files/`, use `filtering/`, `selection/`, `validation/` and `processing/`. Under `embeddings/`, use `generation/`, `batch-planning/` and `preparation/`. Import shared types from their owner with `import type` and avoid circular dependencies.

Keep RAG independent within the modular monolith. Import public functions and types through `rag/index.ts`. Keep filtering constants private. Keep eligibility filtering, prioritization, content retrieval and validation separate. Preserve the option to index high-value files first and others on demand. Do not wire filtering into initialization or routes as part of cleanup.

## Readability

- Use the checked-in Prettier configuration for source and tests. Run `npm run lint:fix` to apply ESLint fixes and format the result. Use `npm run format` for formatting alone.
- Keep related declarations together. Leave a blank line after a declaration group before executable statements, before a return following other statements, and after a guard clause before continuing.
- Always use braces for control flow. Replace nested ternaries with guard clauses, named intermediate values or small helpers. Preserve condition precedence and error responses.

## Import order

Group imports in this order, omitting categories that do not apply to a backend file:

1. Libraries
2. Higher-order components
3. Components
4. Hooks
5. Utilities and services
6. Constants
7. Types
8. Styles

Separate each non-empty group with exactly one blank line. Do not add blank lines between imports within a group.

## Validation

For refactors, run `npm test` before editing to establish a baseline. Add regression tests for changed behavior and failure paths. Preserve existing assertions unless the requested behavior changes.

After code or test changes, run all five checks from `whatsInTheRepo/backend/`.

```sh
npm run format:check
npm run lint
npm run typecheck
npm run build
npm test
```

Check the test counts and investigate failures. Report failures, skipped checks and blockers separately. For database changes, run `npm run test:db` when an authorized Supabase connection is configured. Never substitute live credentials into automated tests.

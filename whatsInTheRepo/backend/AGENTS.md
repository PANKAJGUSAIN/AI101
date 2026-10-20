# Backend Code Structure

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

- `service.ts` for the feature's business logic and external API calls.
- `helper.ts` for small validation, mapping, or result-construction helpers used by that service.
- `types.ts` for types private to that service.
- `index.ts` as the public export surface used by controllers or other services.

Current service modules:

```text
src/services/
├── health.service.ts
├── github/
│   ├── helper.ts
│   ├── index.ts
│   ├── service.ts
│   └── types.ts
├── repositories/
│   ├── helper.ts
│   ├── index.ts
│   ├── service.ts
│   ├── store.ts
│   └── types.ts
└── rag/
    ├── constants.ts
    ├── file-filter.ts
    ├── index.ts
    └── types.ts
```

`health.service.ts` remains a small standalone service for the health check.
`repositories/store.ts` persists initial repository records and initialization updates in Supabase. Repository creation returns an ID after the database insertion succeeds. Metadata retrieval and status updates run asynchronously using state local to each initialization.
`repositories/store.ts` also exposes batch insertion for repository tree entries, with cleanup on failure. Initialization calls it after persisting 95% and persists completion only after it succeeds.
`repositories/store.ts` also provides standalone paginated reads of repository files. The read page size is 500, separate from insertion batching; Supabase defaults to a 1,000-row API limit, configurable in project settings.
`repositories/store.ts` also exposes standalone lookups for selected file paths; it batches up to 50 unique paths and does not change repository status or fetch GitHub contents.
The repository status and file-content endpoints read metadata and file entries from Supabase.

The RAG module is a standalone service within the modular monolith, exposed through `rag/index.ts`. Its filtering constants are internal to the module; consumers import `filterRepositoryFiles()` and public types from the barrel. Filtering is pure eligibility logic, not indexing priority, content retrieval or validation. Hybrid indexing is planned: initial high-value files followed by on-demand indexing. Keep the module loosely coupled so it can be extracted later; do not wire it into repository initialization or routes as part of filtering.

Keep route declarations thin and avoid putting business logic in routes or controllers. Services should return typed results and should not write Express responses. Controllers translate those results into HTTP status codes and response bodies.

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

From `backend/`, run `npm run typecheck` and `npm run build` after TypeScript changes.

# RepoMind — Backend Documentation

Documentation milestone: October 16

## Overview

RepoMind (What's in the Repo?) is a repository explorer for public GitHub repositories. The backend retrieves repository metadata, directory structures and source files. A repository-aware AI assistant using RAG is planned, not yet implemented.

## Stack

- Node.js, Express, TypeScript
- GitHub REST API using native fetch
- Supabase PostgreSQL via `@supabase/supabase-js`
- React, TypeScript and Vite frontend

## Repository initialization

1. Validate and normalize the HTTPS GitHub repository URL on the backend.
2. Generate a UUID and insert an initial repository record into PostgreSQL.
3. Store the record in the temporary JavaScript Map.
4. Schedule initialization with `setImmediate()` and return HTTP 202 with the repository ID.
5. Fetch repository metadata, default branch tree SHA and recursive tree entries.
6. Build a nested directory structure from the flat tree.
7. Mark the Map record completed and allow the frontend to open the workspace.

| Stage | Progress | Persistence |
| --- | --- | --- |
| fetching_metadata | 50% | Database and Map |
| fetching_tree_sha | 70% | Database and Map |
| fetching_file_tree | 80% | Database and Map |
| building_file_tree | 90% | Database metadata and Map |
| storing_repository | 95% | Database metadata and Map |
| completed | 100% | Map only, temporarily |

Truncated GitHub tree responses are rejected rather than presented as complete.

## API

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Health check |
| POST | `/api/repositories` | Validate URL and start initialization |
| GET | `/api/repositories/:repositoryId/status` | Poll initialization progress and retrieve completed tree |
| POST | `/api/repositories/:repositoryId/files` | Retrieve selected source files |

Initialization request: `{ "repositoryUrl": "https://github.com/owner/repository" }`. Successful creation returns HTTP 202 with `{ "repositoryId": "..." }`.

File requests contain a `files` array of objects with `repositoryId` and `path`. The backend resolves paths against the flat tree, retrieves GitHub blobs by SHA and decodes Base64 content as UTF-8. The frontend temporarily caches opened files in memory.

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

Table created; batch insertion helper implemented and reviewed. Integration and end-to-end verification are pending.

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

## Incremental persistence migration

- `insertRepository()` inserts the initial record and verifies the returned ID.
- `updateRepository()` updates mutable processing fields, filters by repository ID and verifies the returned ID.
- `insertRepositoryFiles()` maps flat tree entries into database rows and inserts sequential batches of 500. Empty arrays succeed without a database request. On failure, it stops and attempts repository-specific cleanup, logs safe diagnostics, and returns false.
- `storeRepository()` maintains the temporary Map.
- `getRepositoryById()` currently reads from the Map.
- `persistRepositoryUpdate()` writes to the database before updating the Map. If persistence fails, initialization stops and a failed status is attempted. The Map records failure even if the database remains unavailable.

Identity fields are not updated during initialization. Flat and nested trees are not included in the repositories table payload.

The 95% database / 100% Map difference is intentional until file entries are persisted. This migration avoids breaking existing frontend polling and file browsing while replacing volatile storage incrementally.

## Environment

Backend environment variables:

```dotenv
PORT=5000
FRONTEND_URL=http://localhost:5173
SUPABASE_URL=<project-url>
SUPABASE_SECRET_KEY=<server-only-secret>
```

Never commit `.env` or expose the secret key to the frontend. The frontend runs locally on port 5173. Use the existing package scripts to start the applications.

## Verification and limitations

The latest initialization was confirmed to reach 95% in the database, with metadata and tree SHA present, no truncation and no error. The frontend completion was confirmed by the developer. Full automated test execution has not been independently verified for this documentation.

The Map is lost on process restart. Database reads and file-tree persistence are not migrated yet. `setImmediate()` is not a durable background job mechanism for serverless deployment. GitHub rate limits and large repositories must be considered.

### Batch persistence limitations and TODOs

- Cleanup is best effort, not an atomic rollback. Failed cleanup or ambiguous network outcomes may leave partial rows.
- The helper assumes a new repository ID and a single initialization writer. Re-indexing and concurrent writes need a safer strategy before reuse.
- Planned integration: insert all tree entries at 95%, then persist completion at 100% only after successful insertion. These are separate database operations; a failed final status update can leave stored files with a failed or initializing repository. The existing helper attempts to persist failure, but database unavailability can prevent that too.
- TODO: evaluate a PostgreSQL transaction (for example, a database function) to make file persistence and completion atomic, and design recovery for ambiguous commits.
- TODO: verify batch insertion, cleanup failures, empty trees and final status update failures with tests and database checks.
- TODO: evaluate persistent frontend file caching (IndexedDB) and cache eviction when needed.

## Roadmap

- [x] Validate repository URL and retrieve GitHub metadata
- [x] Fetch and build repository tree
- [x] Browse files and retrieve source content
- [x] Connect PostgreSQL and create tables
- [x] Persist initial record and initialization updates
- [x] Implement batch insertion helper for repository_files (static review only)
- [ ] Integrate and verify flat tree persistence in repository_files
- [ ] Persist final completion after successful tree storage
- [ ] Evaluate atomic persistence and recovery for failed initialization
- [ ] Migrate reads and remove the Map
- [ ] Implement code chunking, embeddings, vector retrieval and Gemini-backed RAG
- [ ] Implement deployment-safe initialization and deploy the application

Planned hosting: GitHub Pages for the frontend and Vercel for the backend, subject to deployment validation.

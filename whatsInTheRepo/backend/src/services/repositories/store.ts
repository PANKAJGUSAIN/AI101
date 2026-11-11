import { Buffer } from "node:buffer";

import { supabase } from "../../config/supabase";
import { isRecord } from "../../utils/validation";
import { isEmbeddingVector } from "../rag/embeddings/generation/embedding";

import {
  normalizeRepositoryId,
  parseRepositoryDatabaseRecord,
  parseRepositoryTreeEntry,
} from "./helper";
import { publishRepositoryIndexingState } from "./indexing-events";

import {
  indexingStageProgress,
  messages,
  REPOSITORY_CHUNKS_BATCH_SIZE,
  REPOSITORY_FILES_BATCH_SIZE,
  REPOSITORY_FILES_LOOKUP_BATCH_SIZE,
  REPOSITORY_FILES_READ_PAGE_SIZE,
} from "./constants";
import { GEMINI_EMBEDDING } from "../rag/embeddings/generation/constants";

import type { RepositoryTreeEntry } from "../github";
import type { RepositoryChunkEmbedding } from "../rag/execution/types";
import type {
  ClaimRepositoryIndexingResult,
  GetRepositoryFilesByPathsResult,
  GetRepositoryFilesFromDatabaseResult,
  GetRepositoryFromDatabaseResult,
  PersistedRepositoryChunk,
  PersistRepositoryChunksResult,
  RepositoryChunkPersistenceData,
  RepositoryChunkPersistenceFailure,
  RepositoryChunkPersistenceFailureReason,
  RepositoryIndexingState,
  RepositoryRecord,
} from "./types";

const repositoryDatabaseColumns =
  "repository_id,owner,name,repository_url,created_at,status,current_stage,progress,repository_metadata,tree_sha,tree_truncated,error,indexing_status,indexing_stage,indexing_progress,indexing_error";

function databaseErrorCode(error: unknown): string | undefined {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string" &&
    /^[0-9A-Z]{5}$/.test(error.code)
  ) {
    return error.code;
  }

  return undefined;
}

function filesLookupFailure(repositoryId: string, offset: number, error?: unknown) {
  console.error("Failed to retrieve repository files.", {
    repositoryId,
    offset,
    code: databaseErrorCode(error),
  });

  return { ok: false, statusCode: 500, message: messages.filesLookup } as const;
}

function repositoryLookupFailure(repositoryId: string, error?: unknown) {
  console.error("Failed to retrieve repository.", { repositoryId, code: databaseErrorCode(error) });

  return { ok: false, statusCode: 500, message: messages.lookup } as const;
}

function parseFileRows(data: unknown, limit: number): RepositoryTreeEntry[] | undefined {
  if (!Array.isArray(data) || data.length > limit) {
    return undefined;
  }

  const entries: RepositoryTreeEntry[] = [];

  for (const row of data) {
    const entry = parseRepositoryTreeEntry(row);

    if (!entry) {
      return undefined;
    }

    entries.push(entry);
  }

  return entries;
}

function toRepositoryFileFilterValue(path: string): string {
  if (!/["\\]/.test(path)) {
    return path;
  }

  // PostgREST quotes reserved characters; the client auto-quotes commas and parentheses only.
  const escaped = path.replace(/["\\]/g, "\\$&");

  return /[,()]/.test(path) ? escaped : `"${escaped}"`;
}

async function cleanupRepositoryFiles(repositoryId: string): Promise<void> {
  try {
    const { error } = await supabase
      .from("repository_files")
      .delete()
      .eq("repository_id", repositoryId);

    if (error) {
      throw error;
    }
  } catch (error) {
    console.error("Failed to clean up repository files.", {
      repositoryId,
      code: databaseErrorCode(error),
    });
  }
}

function repositoryUpdateFields(repository: RepositoryRecord) {
  return {
    status: repository.status,
    current_stage: repository.currentStage,
    progress: repository.progress,
    repository_metadata: repository.repository,
    tree_sha: repository.treeSha,
    tree_truncated: repository.treeTruncated,
    error: repository.error ?? null,
  };
}

function indexingUpdateFields(state: Partial<RepositoryIndexingState>) {
  return {
    ...(state.indexingStatus === undefined ? {} : { indexing_status: state.indexingStatus }),
    ...(state.indexingStage === undefined ? {} : { indexing_stage: state.indexingStage }),
    ...(state.indexingProgress === undefined ? {} : { indexing_progress: state.indexingProgress }),
    ...(state.indexingError === undefined ? {} : { indexing_error: state.indexingError }),
  };
}

export async function insertRepository(repository: RepositoryRecord): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from("repositories")
      .insert({
        repository_id: repository.repositoryId,
        owner: repository.owner,
        name: repository.name,
        repository_url: repository.repositoryUrl,
        created_at: repository.createdAt,
        ...repositoryUpdateFields(repository),
        ...indexingUpdateFields(repository),
      })
      .select("repository_id")
      .single();

    if (!error && data?.repository_id === repository.repositoryId) {
      return true;
    }

    throw error ?? new Error("Missing repository ID");
  } catch (error) {
    console.error("Failed to create repository.", {
      repositoryId: repository.repositoryId,
      code: databaseErrorCode(error),
    });

    return false;
  }
}

export async function updateRepository(repository: RepositoryRecord): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from("repositories")
      .update(repositoryUpdateFields(repository))
      .eq("repository_id", repository.repositoryId)
      .select("repository_id")
      .single();

    return !error && data?.repository_id === repository.repositoryId;
  } catch {
    // Initialization logs the failed stage once for both exceptions and rejected writes.
    return false;
  }
}

export async function claimRepositoryIndexing(
  repositoryId: string,
): Promise<ClaimRepositoryIndexingResult> {
  try {
    const state: RepositoryIndexingState = {
      indexingStatus: "indexing",
      indexingStage: "preparing_files",
      indexingProgress: indexingStageProgress.preparing_files,
      indexingError: null,
    };
    const { data, error } = await supabase
      .from("repositories")
      .update(indexingUpdateFields(state))
      .eq("repository_id", repositoryId)
      .eq("indexing_status", "pending")
      .select("repository_id,indexing_status,indexing_stage,indexing_progress,indexing_error")
      .maybeSingle();

    if (error) {
      throw error;
    }

    if (data === null || (Array.isArray(data) && data.length === 0)) {
      return { ok: true, claimed: false };
    }

    const row = Array.isArray(data) ? (data.length === 1 ? data[0] : undefined) : data;

    if (!isRecord(row) || row.repository_id !== repositoryId) {
      throw new Error("Invalid indexing claim response.");
    }

    publishRepositoryIndexingState(repositoryId, persistedIndexingState(row, state));

    return { ok: true, claimed: true };
  } catch (error) {
    console.error("Failed to claim repository indexing.", {
      repositoryId,
      code: databaseErrorCode(error),
    });

    return { ok: false, statusCode: 500, message: messages.indexingPersistence };
  }
}

export async function updateRepositoryIndexing(
  repositoryId: string,
  state: Partial<RepositoryIndexingState>,
): Promise<boolean> {
  try {
    const fields = indexingUpdateFields(state);

    if (Object.keys(fields).length === 0) {
      return true;
    }

    const { data, error } = await supabase
      .from("repositories")
      .update(fields)
      .eq("repository_id", repositoryId)
      .select("repository_id,indexing_status,indexing_stage,indexing_progress,indexing_error")
      .single();

    if (error) {
      throw error;
    }

    if (!isRecord(data) || data.repository_id !== repositoryId) {
      throw new Error("Invalid indexing update response.");
    }

    let persisted = persistedIndexingState(data, state);

    if (
      persisted.indexingStatus === undefined ||
      persisted.indexingStage === undefined ||
      persisted.indexingProgress === undefined
    ) {
      const current = await getRepositoryFromDatabase(repositoryId);

      if (current.ok) {
        persisted = current.data;
      }
    }

    if (
      persisted.indexingStatus !== undefined &&
      persisted.indexingStage !== undefined &&
      persisted.indexingProgress !== undefined
    ) {
      publishRepositoryIndexingState(repositoryId, persisted);
    }

    return true;
  } catch (error) {
    console.error("Failed to persist repository indexing status.", {
      repositoryId,
      code: databaseErrorCode(error),
    });

    return false;
  }
}

function persistedIndexingState(
  row: Record<string, unknown>,
  fallback: Partial<RepositoryIndexingState>,
): Partial<RepositoryIndexingState> {
  return {
    indexingStatus:
      typeof row.indexing_status === "string"
        ? (row.indexing_status as RepositoryIndexingState["indexingStatus"])
        : fallback.indexingStatus,
    indexingStage:
      typeof row.indexing_stage === "string"
        ? (row.indexing_stage as RepositoryIndexingState["indexingStage"])
        : fallback.indexingStage,
    indexingProgress:
      typeof row.indexing_progress === "number" ? row.indexing_progress : fallback.indexingProgress,
    indexingError:
      row.indexing_error === null || typeof row.indexing_error === "string"
        ? row.indexing_error
        : fallback.indexingError,
  };
}

export async function getRepositoryFromDatabase(
  repositoryId: string,
): Promise<GetRepositoryFromDatabaseResult> {
  try {
    const { data, error } = await supabase
      .from("repositories")
      .select(repositoryDatabaseColumns)
      .eq("repository_id", repositoryId)
      .maybeSingle();

    if (error) {
      return repositoryLookupFailure(repositoryId, error);
    }

    if (data === null) {
      return {
        ok: false,
        statusCode: 404,
        message: "Repository was not found.",
      };
    }

    const repository = parseRepositoryDatabaseRecord(data, repositoryId);

    if (!repository) {
      return repositoryLookupFailure(repositoryId);
    }

    return { ok: true, data: repository };
  } catch (error) {
    return repositoryLookupFailure(repositoryId, error);
  }
}

export async function getRepositoryFilesFromDatabase(
  repositoryId: string,
): Promise<GetRepositoryFilesFromDatabaseResult> {
  const entries: RepositoryTreeEntry[] = [];
  let offset = 0;

  try {
    while (true) {
      const { data, error } = await supabase
        .from("repository_files")
        .select("path,type,sha,size")
        .eq("repository_id", repositoryId)
        .order("path", { ascending: true })
        .range(offset, offset + REPOSITORY_FILES_READ_PAGE_SIZE - 1);

      if (error) {
        return filesLookupFailure(repositoryId, offset, error);
      }

      const rows = parseFileRows(data, REPOSITORY_FILES_READ_PAGE_SIZE);

      if (!rows) {
        return filesLookupFailure(repositoryId, offset);
      }

      entries.push(...rows);
      if (rows.length < REPOSITORY_FILES_READ_PAGE_SIZE) {
        return { ok: true, data: entries };
      }

      offset += REPOSITORY_FILES_READ_PAGE_SIZE;
    }
  } catch (error) {
    return filesLookupFailure(repositoryId, offset, error);
  }
}

export async function getRepositoryFilesByPaths(
  repositoryId: string,
  paths: string[],
): Promise<GetRepositoryFilesByPathsResult> {
  const uniquePaths = [...new Set(paths)];
  const entries: RepositoryTreeEntry[] = [];
  let offset = 0;

  try {
    for (; offset < uniquePaths.length; offset += REPOSITORY_FILES_LOOKUP_BATCH_SIZE) {
      const batch = uniquePaths.slice(offset, offset + REPOSITORY_FILES_LOOKUP_BATCH_SIZE);
      const requestedPaths = new Set(batch);
      const { data, error } = await supabase
        .from("repository_files")
        .select("path,type,sha,size")
        .eq("repository_id", repositoryId)
        .in("path", batch.map(toRepositoryFileFilterValue));

      if (error) {
        return filesLookupFailure(repositoryId, offset, error);
      }

      const rows = parseFileRows(data, REPOSITORY_FILES_LOOKUP_BATCH_SIZE);

      if (!rows) {
        return filesLookupFailure(repositoryId, offset);
      }

      entries.push(...rows.filter((entry) => requestedPaths.has(entry.path)));
    }

    return { ok: true, data: entries };
  } catch (error) {
    return filesLookupFailure(repositoryId, offset, error);
  }
}

interface RepositoryFileIdentity {
  fileId: string;
  path: string;
  type: "blob" | "tree";
  sha: string;
}

interface ChunkWrite {
  inputIndex: number;
  fileId: string;
  filePath: string;
  chunkIndex: number;
  row: {
    file_id: string;
    chunk_index: number;
    content: string;
    language: string;
    start_line: number;
    end_line: number;
    symbol_name: string | null;
    symbol_type: string | null;
    size_bytes: number;
    embedding: number[];
    embedding_model: string;
  };
}

export async function persistRepositoryChunks(
  repositoryId: string,
  embeddings: readonly RepositoryChunkEmbedding[],
): Promise<PersistRepositoryChunksResult> {
  const data: RepositoryChunkPersistenceData = { persistedChunks: [], failedChunks: [] };
  const normalizedId = normalizeRepositoryId(repositoryId);

  if (!normalizedId) {
    data.failedChunks.push(chunkFailure(undefined, "invalid_repository_id"));

    return { ok: false, statusCode: 400, message: messages.invalidId, data };
  }

  if (!Array.isArray(embeddings)) {
    data.failedChunks.push(chunkFailure(undefined, "invalid_input"));

    return { ok: false, statusCode: 400, message: messages.chunksInvalid, data };
  }

  if (embeddings.length === 0) {
    return { ok: true, data };
  }

  const paths = new Set<string>();
  const indexes = new Set<number>();
  const identities = new Map<string, number[]>();

  for (const embedding of embeddings) {
    const failure = validateChunkInput(embedding);

    if (failure) {
      data.failedChunks.push(failure);
      continue;
    }

    if (indexes.has(embedding.inputIndex)) {
      data.failedChunks.push(chunkFailure(embedding, "duplicate_input_index"));
    } else {
      indexes.add(embedding.inputIndex);
    }

    paths.add(embedding.file.entry.path);
    const identity = `${embedding.file.entry.path}\0${embedding.chunk.chunkIndex}`;
    const matches = identities.get(identity) ?? [];

    matches.push(embedding.inputIndex);
    identities.set(identity, matches);
  }

  for (const embedding of embeddings) {
    if (
      !isRecord(embedding) ||
      !isRecord(embedding.file) ||
      !isRecord(embedding.file.entry) ||
      !isRecord(embedding.chunk) ||
      typeof embedding.chunk.chunkIndex !== "number"
    ) {
      continue;
    }

    const identity = `${embedding.file.entry.path}\0${embedding.chunk.chunkIndex}`;

    if (
      (identities.get(identity)?.length ?? 0) > 1 &&
      !data.failedChunks.some(
        (item) => item.inputIndex === embedding.inputIndex && item.reason === "duplicate_chunk",
      )
    ) {
      data.failedChunks.push(chunkFailure(embedding, "duplicate_chunk"));
    }
  }

  if (data.failedChunks.length > 0) {
    return { ok: false, statusCode: 400, message: messages.chunksInvalid, data };
  }

  let fileIds: Map<string, RepositoryFileIdentity[]>;

  try {
    fileIds = await lookupRepositoryFileIdentities(normalizedId, [...paths]);
  } catch (error) {
    logChunkFailure(normalizedId, "lookup", error);
    for (const embedding of embeddings) {
      data.failedChunks.push(chunkFailure(embedding, "lookup_failed"));
    }

    return { ok: false, statusCode: 500, message: messages.chunksPersistence, data };
  }

  const writes: ChunkWrite[] = [];

  for (const embedding of embeddings) {
    const matches = fileIds.get(embedding.file.entry.path) ?? [];

    if (matches.length === 0) {
      data.failedChunks.push(chunkFailure(embedding, "missing_file_mapping"));
      continue;
    }

    if (
      matches.length !== 1 ||
      matches[0].type !== "blob" ||
      embedding.file.entry.type !== "blob" ||
      matches[0].sha !== embedding.file.entry.sha ||
      matches[0].path !== embedding.file.entry.path
    ) {
      data.failedChunks.push(chunkFailure(embedding, "file_mapping_mismatch"));
      continue;
    }

    writes.push({
      inputIndex: embedding.inputIndex,
      fileId: matches[0].fileId,
      filePath: matches[0].path,
      chunkIndex: embedding.chunk.chunkIndex,
      row: {
        file_id: matches[0].fileId,
        chunk_index: embedding.chunk.chunkIndex,
        content: embedding.chunk.content,
        language: embedding.chunk.language,
        start_line: embedding.chunk.startLine,
        end_line: embedding.chunk.endLine,
        symbol_name: embedding.chunk.symbolName ?? null,
        symbol_type: embedding.chunk.symbolType ?? null,
        size_bytes: embedding.chunk.sizeBytes,
        embedding: [...embedding.embedding],
        embedding_model: GEMINI_EMBEDDING.model,
      },
    });
  }

  const databaseIdentities = new Map<string, ChunkWrite[]>();

  for (const write of writes) {
    const identity = `${write.fileId}\0${write.chunkIndex}`;
    const matches = databaseIdentities.get(identity) ?? [];

    matches.push(write);
    databaseIdentities.set(identity, matches);
  }

  for (const matches of databaseIdentities.values()) {
    if (matches.length > 1) {
      for (const write of matches) {
        data.failedChunks.push(chunkFailure(write, "duplicate_chunk"));
      }
    }
  }

  if (data.failedChunks.length > 0) {
    const statusCode = data.failedChunks.some((item) => item.reason === "missing_file_mapping")
      ? 404
      : data.failedChunks.some(
            (item) => item.reason === "file_mapping_mismatch" || item.reason === "duplicate_chunk",
          )
        ? 409
        : 400;

    return {
      ok: false,
      statusCode,
      message:
        statusCode === 404
          ? messages.chunksMissing
          : statusCode === 409
            ? messages.chunksConflict
            : messages.chunksInvalid,
      data,
    };
  }

  for (let offset = 0; offset < writes.length; offset += REPOSITORY_CHUNKS_BATCH_SIZE) {
    const batch = writes.slice(offset, offset + REPOSITORY_CHUNKS_BATCH_SIZE);

    try {
      const { data: rows, error } = await supabase
        .from("repository_chunks")
        .upsert(
          batch.map((write) => write.row),
          { onConflict: "file_id,chunk_index" },
        )
        .select("chunk_id,file_id,chunk_index");

      if (error) {
        throw error;
      }

      if (!Array.isArray(rows)) {
        throw new Error("Invalid chunk persistence response.");
      }

      const expected = new Map(
        batch.map((write) => [`${write.fileId}\0${write.chunkIndex}`, write]),
      );
      const confirmed = new Map<string, PersistedRepositoryChunk>();

      for (const row of rows) {
        if (
          !isRecord(row) ||
          typeof row.chunk_id !== "string" ||
          typeof row.file_id !== "string" ||
          typeof row.chunk_index !== "number" ||
          !Number.isSafeInteger(row.chunk_index)
        ) {
          logChunkFailure(normalizedId, "write");
          continue;
        }

        const chunkId = normalizeRepositoryId(row.chunk_id);
        const fileId = normalizeRepositoryId(row.file_id);

        if (!chunkId || !fileId) {
          logChunkFailure(normalizedId, "write");
          continue;
        }

        const identity = `${fileId}\0${row.chunk_index}`;
        const write = expected.get(identity);

        if (!write || confirmed.has(identity)) {
          logChunkFailure(normalizedId, "write");
          continue;
        }

        confirmed.set(identity, {
          inputIndex: write.inputIndex,
          fileId,
          filePath: write.filePath,
          chunkIndex: write.chunkIndex,
          chunkId,
        });
      }

      for (const [identity, write] of expected) {
        const persisted = confirmed.get(identity);

        if (persisted) {
          data.persistedChunks.push(persisted);
        } else {
          data.failedChunks.push(chunkFailure(write, "unconfirmed_write"));
        }
      }
    } catch (error) {
      logChunkFailure(normalizedId, "write", error);
      for (const write of batch) {
        data.failedChunks.push(chunkFailure(write, "database_write_failed"));
      }
    }
  }

  if (data.failedChunks.length > 0) {
    return { ok: false, statusCode: 500, message: messages.chunksPersistence, data };
  }

  return { ok: true, data };
}

async function lookupRepositoryFileIdentities(
  repositoryId: string,
  paths: string[],
): Promise<Map<string, RepositoryFileIdentity[]>> {
  const identities = new Map<string, RepositoryFileIdentity[]>();

  for (let offset = 0; offset < paths.length; offset += REPOSITORY_FILES_LOOKUP_BATCH_SIZE) {
    const batch = paths.slice(offset, offset + REPOSITORY_FILES_LOOKUP_BATCH_SIZE);
    const requested = new Set(batch);
    const { data, error } = await supabase
      .from("repository_files")
      .select("file_id,path,type,sha,repository_id")
      .eq("repository_id", repositoryId)
      .in("path", batch.map(toRepositoryFileFilterValue));

    if (error) {
      throw error;
    }

    if (!Array.isArray(data) || data.length > REPOSITORY_FILES_LOOKUP_BATCH_SIZE) {
      throw new Error("Invalid repository file lookup response.");
    }

    for (const row of data) {
      if (!isRecord(row) || typeof row.path !== "string" || row.path.trim().length === 0) {
        throw new Error("Invalid repository file identity.");
      }

      if (!requested.has(row.path)) {
        throw new Error("Unexpected repository file lookup path.");
      }

      if (
        typeof row.file_id !== "string" ||
        typeof row.sha !== "string" ||
        row.sha.trim().length === 0 ||
        (row.type !== "blob" && row.type !== "tree")
      ) {
        throw new Error("Invalid repository file identity.");
      }

      const fileId = normalizeRepositoryId(row.file_id);

      if (!fileId) {
        throw new Error("Invalid repository file ID.");
      }

      if (
        typeof row.repository_id !== "string" ||
        normalizeRepositoryId(row.repository_id) !== repositoryId
      ) {
        throw new Error("Invalid repository file repository ID.");
      }

      const matches = identities.get(row.path) ?? [];

      matches.push({ fileId, path: row.path, type: row.type, sha: row.sha });
      identities.set(row.path, matches);
    }
  }

  return identities;
}

function validateChunkInput(
  value: RepositoryChunkEmbedding,
): RepositoryChunkPersistenceFailure | undefined {
  if (
    !isRecord(value) ||
    typeof value.inputIndex !== "number" ||
    !Number.isSafeInteger(value.inputIndex) ||
    value.inputIndex < 0
  ) {
    return chunkFailure(undefined, "invalid_input");
  }

  if (
    !isRecord(value.file) ||
    !isRecord(value.file.entry) ||
    typeof value.file.entry.path !== "string" ||
    value.file.entry.path.trim().length === 0 ||
    typeof value.file.entry.sha !== "string" ||
    value.file.entry.sha.trim().length === 0 ||
    value.file.entry.type !== "blob" ||
    !isRecord(value.chunk) ||
    value.chunk.filePath !== value.file.entry.path
  ) {
    return chunkFailure(value, "file_mapping_mismatch");
  }

  const chunk = value.chunk;

  if (
    typeof chunk.chunkIndex !== "number" ||
    !Number.isSafeInteger(chunk.chunkIndex) ||
    chunk.chunkIndex < 0 ||
    typeof chunk.content !== "string" ||
    chunk.content.length === 0 ||
    typeof chunk.language !== "string" ||
    chunk.language.trim().length === 0 ||
    typeof chunk.startLine !== "number" ||
    !Number.isSafeInteger(chunk.startLine) ||
    chunk.startLine < 1 ||
    typeof chunk.endLine !== "number" ||
    !Number.isSafeInteger(chunk.endLine) ||
    chunk.endLine < chunk.startLine ||
    typeof chunk.sizeBytes !== "number" ||
    !Number.isSafeInteger(chunk.sizeBytes) ||
    chunk.sizeBytes <= 0 ||
    chunk.sizeBytes !== Buffer.byteLength(chunk.content, "utf8") ||
    (chunk.symbolName !== undefined && typeof chunk.symbolName !== "string") ||
    (chunk.symbolType !== undefined && typeof chunk.symbolType !== "string")
  ) {
    return chunkFailure(value, "invalid_chunk");
  }

  if (!isEmbeddingVector(value.embedding)) {
    return chunkFailure(value, "invalid_vector");
  }

  return undefined;
}

function chunkFailure(
  item: unknown,
  reason: RepositoryChunkPersistenceFailureReason,
): RepositoryChunkPersistenceFailure {
  const inputIndex =
    isRecord(item) && typeof item.inputIndex === "number" ? item.inputIndex : undefined;
  const filePath =
    isRecord(item) && typeof item.filePath === "string"
      ? item.filePath
      : isRecord(item) &&
          isRecord(item.file) &&
          isRecord(item.file.entry) &&
          typeof item.file.entry.path === "string"
        ? item.file.entry.path
        : undefined;
  const chunkIndex =
    isRecord(item) && typeof item.chunkIndex === "number"
      ? item.chunkIndex
      : isRecord(item) && isRecord(item.chunk) && typeof item.chunk.chunkIndex === "number"
        ? item.chunk.chunkIndex
        : undefined;

  return {
    ...(inputIndex === undefined ? {} : { inputIndex }),
    ...(filePath === undefined ? {} : { filePath }),
    ...(chunkIndex === undefined ? {} : { chunkIndex }),
    reason,
    message:
      reason === "invalid_repository_id"
        ? messages.invalidId
        : reason === "missing_file_mapping"
          ? messages.chunksMissing
          : reason === "lookup_failed" ||
              reason === "database_write_failed" ||
              reason === "unconfirmed_write"
            ? messages.chunksPersistence
            : reason === "file_mapping_mismatch" || reason === "duplicate_chunk"
              ? messages.chunksConflict
              : messages.chunksInvalid,
  };
}

function logChunkFailure(repositoryId: string, stage: "lookup" | "write", error?: unknown): void {
  console.error("Failed to persist repository chunks.", {
    repositoryId,
    stage,
    code: databaseErrorCode(error),
  });
}

export async function insertRepositoryFiles(
  repositoryId: string,
  entries: RepositoryTreeEntry[],
): Promise<boolean> {
  let batchStart = 0;

  try {
    for (; batchStart < entries.length; batchStart += REPOSITORY_FILES_BATCH_SIZE) {
      const batch = entries.slice(batchStart, batchStart + REPOSITORY_FILES_BATCH_SIZE);
      const { error } = await supabase.from("repository_files").insert(
        batch.map((entry) => ({
          repository_id: repositoryId,
          path: entry.path,
          type: entry.type,
          sha: entry.sha,
          size: entry.size ?? null,
        })),
      );

      if (error) {
        throw error;
      }
    }

    return true;
  } catch (error) {
    console.error("Failed to insert repository files.", {
      repositoryId,
      batchStart,
      code: databaseErrorCode(error),
    });
    await cleanupRepositoryFiles(repositoryId);

    return false;
  }
}

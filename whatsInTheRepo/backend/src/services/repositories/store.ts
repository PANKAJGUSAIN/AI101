import { supabase } from "../../config/supabase";

import {
  parseRepositoryDatabaseRecord,
  parseRepositoryTreeEntry,
} from "./helper";

import {
  messages,
  REPOSITORY_FILES_BATCH_SIZE,
  REPOSITORY_FILES_LOOKUP_BATCH_SIZE,
  REPOSITORY_FILES_READ_PAGE_SIZE,
} from "./constants";

import type { RepositoryTreeEntry } from "../github";
import type {
  GetRepositoryFilesByPathsResult,
  GetRepositoryFilesFromDatabaseResult,
  GetRepositoryFromDatabaseResult,
  RepositoryRecord,
} from "./types";

const repositoryDatabaseColumns =
  "repository_id,owner,name,repository_url,created_at,status,current_stage,progress,repository_metadata,tree_sha,tree_truncated,error";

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

function filesLookupFailure(
  repositoryId: string,
  offset: number,
  error?: unknown,
) {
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
  if (!Array.isArray(data) || data.length > limit) return undefined;

  const entries: RepositoryTreeEntry[] = [];
  for (const row of data) {
    const entry = parseRepositoryTreeEntry(row);
    if (!entry) return undefined;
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

    if (error) throw error;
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

export async function insertRepository(
  repository: RepositoryRecord,
): Promise<boolean> {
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
      })
      .select("repository_id")
      .single();

    if (!error && data?.repository_id === repository.repositoryId) return true;
    throw error ?? new Error("Missing repository ID");
  } catch (error) {
    console.error("Failed to create repository.", {
      repositoryId: repository.repositoryId,
      code: databaseErrorCode(error),
    });
    return false;
  }
}

export async function updateRepository(
  repository: RepositoryRecord,
): Promise<boolean> {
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

export async function getRepositoryFromDatabase(
  repositoryId: string,
): Promise<GetRepositoryFromDatabaseResult> {
  try {
    const { data, error } = await supabase
      .from("repositories")
      .select(repositoryDatabaseColumns)
      .eq("repository_id", repositoryId)
      .maybeSingle();

    if (error) return repositoryLookupFailure(repositoryId, error);

    if (data === null) {
      return {
        ok: false,
        statusCode: 404,
        message: "Repository was not found.",
      };
    }

    const repository = parseRepositoryDatabaseRecord(data, repositoryId);
    if (!repository) return repositoryLookupFailure(repositoryId);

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

      if (error) return filesLookupFailure(repositoryId, offset, error);
      const rows = parseFileRows(data, REPOSITORY_FILES_READ_PAGE_SIZE);
      if (!rows) return filesLookupFailure(repositoryId, offset);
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

      if (error) return filesLookupFailure(repositoryId, offset, error);
      const rows = parseFileRows(data, REPOSITORY_FILES_LOOKUP_BATCH_SIZE);
      if (!rows) return filesLookupFailure(repositoryId, offset);
      entries.push(...rows.filter((entry) => requestedPaths.has(entry.path)));
    }

    return { ok: true, data: entries };
  } catch (error) {
    return filesLookupFailure(repositoryId, offset, error);
  }
}

export async function insertRepositoryFiles(
  repositoryId: string,
  entries: RepositoryTreeEntry[],
): Promise<boolean> {
  let batchStart = 0;

  try {
    for (
      ;
      batchStart < entries.length;
      batchStart += REPOSITORY_FILES_BATCH_SIZE
    ) {
      const batch = entries.slice(
        batchStart,
        batchStart + REPOSITORY_FILES_BATCH_SIZE,
      );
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

import { supabase } from "../../config/supabase";

import {
  parseRepositoryDatabaseRecord,
  parseRepositoryTreeEntry,
} from "./helper";

import type { RepositoryTreeEntry } from "../github";
import type {
  GetRepositoryFilesByPathsResult,
  GetRepositoryFilesFromDatabaseResult,
  GetRepositoryFromDatabaseResult,
  RepositoryRecord,
} from "./types";

const repositories = new Map<string, RepositoryRecord>();
const REPOSITORY_FILES_BATCH_SIZE = 500;
const REPOSITORY_FILES_READ_PAGE_SIZE = 500;
const REPOSITORY_FILES_LOOKUP_BATCH_SIZE = 50;
const repositoryDatabaseColumns =
  "repository_id,owner,name,repository_url,created_at,status,current_stage,progress,repository_metadata,tree_sha,tree_truncated,error";
const repositoryLookupErrorMessage =
  "Unable to retrieve repository. Please try again later.";
const repositoryFilesLookupErrorMessage =
  "Unable to retrieve repository files. Please try again later.";

function getRepositoryFilesErrorCode(error: unknown): string | undefined {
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

function logRepositoryFilesRetrievalFailure(
  repositoryId: string,
  offset: number,
  error?: unknown,
): void {
  console.error("Failed to retrieve repository files.", {
    repositoryId,
    offset,
    code: getRepositoryFilesErrorCode(error),
  });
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
      console.error("Failed to clean up repository files.", {
        repositoryId,
        code: getRepositoryFilesErrorCode(error),
      });
    }
  } catch (error) {
    console.error("Failed to clean up repository files.", {
      repositoryId,
      code: getRepositoryFilesErrorCode(error),
    });
  }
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
        status: repository.status,
        current_stage: repository.currentStage,
        progress: repository.progress,
        repository_metadata: repository.repository,
        tree_sha: repository.treeSha,
        tree_truncated: repository.treeTruncated,
        error: repository.error ?? null,
      })
      .select("repository_id")
      .single();

    return !error && data?.repository_id === repository.repositoryId;
  } catch {
    return false;
  }
}

export async function updateRepository(
  repository: RepositoryRecord,
): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from("repositories")
      .update({
        status: repository.status,
        current_stage: repository.currentStage,
        progress: repository.progress,
        repository_metadata: repository.repository,
        tree_sha: repository.treeSha,
        tree_truncated: repository.treeTruncated,
        error: repository.error ?? null,
      })
      .eq("repository_id", repository.repositoryId)
      .select("repository_id")
      .single();

    return !error && data?.repository_id === repository.repositoryId;
  } catch {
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

    if (error) {
      return {
        ok: false,
        statusCode: 500,
        message: repositoryLookupErrorMessage,
      };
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
      return {
        ok: false,
        statusCode: 500,
        message: repositoryLookupErrorMessage,
      };
    }

    return { ok: true, data: repository };
  } catch {
    return {
      ok: false,
      statusCode: 500,
      message: repositoryLookupErrorMessage,
    };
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
        logRepositoryFilesRetrievalFailure(repositoryId, offset, error);
        return {
          ok: false,
          statusCode: 500,
          message: repositoryFilesLookupErrorMessage,
        };
      }

      if (
        !Array.isArray(data) ||
        data.length > REPOSITORY_FILES_READ_PAGE_SIZE
      ) {
        logRepositoryFilesRetrievalFailure(repositoryId, offset);
        return {
          ok: false,
          statusCode: 500,
          message: repositoryFilesLookupErrorMessage,
        };
      }

      for (const row of data) {
        const entry = parseRepositoryTreeEntry(row);
        if (!entry) {
          logRepositoryFilesRetrievalFailure(repositoryId, offset);
          return {
            ok: false,
            statusCode: 500,
            message: repositoryFilesLookupErrorMessage,
          };
        }
        entries.push(entry);
      }

      if (data.length < REPOSITORY_FILES_READ_PAGE_SIZE) {
        return { ok: true, data: entries };
      }

      offset += REPOSITORY_FILES_READ_PAGE_SIZE;
    }
  } catch (error) {
    logRepositoryFilesRetrievalFailure(repositoryId, offset, error);
    return {
      ok: false,
      statusCode: 500,
      message: repositoryFilesLookupErrorMessage,
    };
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
        logRepositoryFilesRetrievalFailure(repositoryId, offset, error);
        return {
          ok: false,
          statusCode: 500,
          message: repositoryFilesLookupErrorMessage,
        };
      }

      if (!Array.isArray(data) || data.length > REPOSITORY_FILES_LOOKUP_BATCH_SIZE) {
        logRepositoryFilesRetrievalFailure(repositoryId, offset);
        return {
          ok: false,
          statusCode: 500,
          message: repositoryFilesLookupErrorMessage,
        };
      }

      for (const row of data) {
        const entry = parseRepositoryTreeEntry(row);
        if (!entry) {
          logRepositoryFilesRetrievalFailure(repositoryId, offset);
          return {
            ok: false,
            statusCode: 500,
            message: repositoryFilesLookupErrorMessage,
          };
        }
        if (requestedPaths.has(entry.path)) {
          entries.push(entry);
        }
      }
    }

    return { ok: true, data: entries };
  } catch (error) {
    logRepositoryFilesRetrievalFailure(repositoryId, offset, error);
    return {
      ok: false,
      statusCode: 500,
      message: repositoryFilesLookupErrorMessage,
    };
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
      code: getRepositoryFilesErrorCode(error),
    });
    await cleanupRepositoryFiles(repositoryId);
    return false;
  }
}

export function storeRepository(repository: RepositoryRecord): void {
  repositories.set(repository.repositoryId, { ...repository });
}

export function getRepositoryById(
  repositoryId: string,
): RepositoryRecord | undefined {
  const repository = repositories.get(repositoryId);
  if (!repository) {
    return undefined;
  }

  return {
    ...repository,
    repository: repository.repository ? { ...repository.repository } : null,
  };
}

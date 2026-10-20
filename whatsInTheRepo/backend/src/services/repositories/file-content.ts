import { isRecord } from "../../utils/validation";
import { fetchGitHubBlob } from "../github";
import { normalizeRepositoryId } from "./helper";
import { getRepositoryFilesByPaths, getRepositoryFromDatabase } from "./store";

import { MAX_CONCURRENT_FILE_FETCHES, messages } from "./constants";

import type { RepositoryTreeEntry } from "../github";
import type {
  GetRepositoryFileContentsResult,
  RepositoryFileContentResult,
  RepositoryMetadataRecord,
} from "./types";

export async function fetchRepositoryFileContent(
  repositoryId: string,
  filePath: string,
): Promise<RepositoryFileContentResult> {
  if (repositoryId.trim().length === 0) {
    return fileFailure(filePath, messages.missingId);
  }

  const normalizedPath = filePath.trim();
  if (normalizedPath.length === 0) {
    return fileFailure(filePath, "File path is required.");
  }

  const result = await fetchRepositoryFileContents(repositoryId, [
    { repositoryId, path: normalizedPath },
  ]);
  if (!result.ok) {
    return fileFailure(
      normalizedPath,
      result.statusCode === 404 ? "Repository not found." : result.message,
    );
  }

  return result.data.files[0] ?? fileFailure(normalizedPath, messages.missingFile);
}

export async function fetchRepositoryFileContents(
  repositoryId: string,
  body: unknown,
): Promise<GetRepositoryFileContentsResult> {
  if (repositoryId.trim().length === 0) {
    return {
      ok: false,
      statusCode: 400,
      message: messages.missingId,
    };
  }

  const normalizedRepositoryId = normalizeRepositoryId(repositoryId);
  if (!normalizedRepositoryId) {
    return {
      ok: false,
      statusCode: 400,
      message: messages.invalidId,
    };
  }

  const validation = parseRepositoryFileContentsRequest(body, normalizedRepositoryId);
  if (!validation.valid) {
    return {
      ok: false,
      statusCode: 400,
      message: validation.message,
    };
  }

  const result = await getRepositoryFromDatabase(normalizedRepositoryId);
  if (!result.ok) {
    return result;
  }

  const record = result.data;
  if (record.status !== "completed") {
    return {
      ok: false,
      statusCode: 409,
      message: "Repository file tree is not ready.",
    };
  }

  const lookup = await getRepositoryFilesByPaths(record.repositoryId, validation.data);
  if (!lookup.ok) {
    return lookup;
  }

  const filesByPath = new Map(
    lookup.data.map((entry) => [entry.path, entry]),
  );
  const paths = validation.data;
  const files: RepositoryFileContentResult[] = [];
  let nextIndex = 0;

  async function fetchNextFiles() {
    while (nextIndex < paths.length) {
      const index = nextIndex++;
      const path = paths[index];
      files[index] = await fetchRepositoryFileContentFromEntry(record, path, filesByPath.get(path));
    }
  }

  const workerCount = Math.min(MAX_CONCURRENT_FILE_FETCHES, paths.length);
  await Promise.all(Array.from({ length: workerCount }, fetchNextFiles));

  return { ok: true, data: { files } };
}

function parseRepositoryFileContentsRequest(
  body: unknown,
  repositoryId: string,
): { valid: true; data: string[] } | { valid: false; message: string } {
  const selectedFiles = Array.isArray(body)
    ? body
    : isRecord(body) && Array.isArray(body.files)
      ? body.files
      : null;

  if (!selectedFiles) {
    return {
      valid: false,
      message:
        "Request body must be a selected-files array or an object with a files array.",
    };
  }

  if (selectedFiles.length === 0) {
    return {
      valid: false,
      message: "files must contain at least one selected file.",
    };
  }

  const paths: string[] = [];
  for (const file of selectedFiles) {
    if (!isRecord(file)) {
      return {
        valid: false,
        message: "Each selected file must be a JSON object.",
      };
    }

    if (normalizeRepositoryId(file.repositoryId) !== repositoryId) {
      return {
        valid: false,
        message: "Selected file repositoryId does not match the repository.",
      };
    }

    if (typeof file.path !== "string" || file.path.trim().length === 0) {
      return {
        valid: false,
        message: "Each selected file must include a valid path.",
      };
    }

    paths.push(file.path.trim());
  }

  return { valid: true, data: paths };
}

async function fetchRepositoryFileContentFromEntry(
  record: RepositoryMetadataRecord,
  filePath: string,
  entry: RepositoryTreeEntry | undefined,
): Promise<RepositoryFileContentResult> {
  if (!entry) {
    return fileFailure(filePath, messages.missingFile);
  }

  if (entry.type !== "blob") {
    return fileFailure(filePath, "Requested path is not a file.");
  }

  try {
    const blobResult = await fetchGitHubBlob(
      record.owner,
      record.name,
      entry.sha,
    );

    if (!blobResult.ok) {
      return fileFailure(filePath, blobResult.message);
    }

    return {
      path: filePath,
      content: blobResult.data.content,
      success: true,
    };
  } catch {
    console.error("Failed to fetch repository file content.", { repositoryId: record.repositoryId });
    return fileFailure(
      filePath,
      "Unable to fetch file content. Please try again later.",
    );
  }
}

function fileFailure(
  path: string,
  error: string,
): RepositoryFileContentResult {
  return { path, success: false, error };
}

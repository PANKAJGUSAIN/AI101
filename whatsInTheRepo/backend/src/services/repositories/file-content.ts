import { fetchGitHubBlob } from "../github";
import { isRecord } from "./helper";
import { getRepositoryById } from "./store";
import type {
  GetRepositoryFileContentsResult,
  RepositoryFileContentResult,
  RepositoryRecord,
} from "./types";

export async function fetchRepositoryFileContent(
  repositoryId: string,
  filePath: string,
): Promise<RepositoryFileContentResult> {
  if (repositoryId.trim().length === 0) {
    return fileFailure(filePath, "Repository ID is required.");
  }

  const normalizedPath = filePath.trim();
  if (normalizedPath.length === 0) {
    return fileFailure(filePath, "File path is required.");
  }

  const record = getRepositoryById(repositoryId);
  if (!record) {
    return fileFailure(normalizedPath, "Repository not found.");
  }

  if (record.status !== "completed" || !record.flatTree) {
    return fileFailure(
      normalizedPath,
      "Repository file tree is not ready.",
    );
  }

  return fetchRepositoryFileContentFromRecord(record, normalizedPath);
}

export async function fetchRepositoryFileContents(
  repositoryId: string,
  body: unknown,
): Promise<GetRepositoryFileContentsResult> {
  if (repositoryId.trim().length === 0) {
    return {
      ok: false,
      statusCode: 400,
      message: "Repository ID is required.",
    };
  }

  const validation = parseRepositoryFileContentsRequest(body, repositoryId);
  if (!validation.valid) {
    return {
      ok: false,
      statusCode: 400,
      message: validation.message,
    };
  }

  const record = getRepositoryById(repositoryId);
  if (!record) {
    return {
      ok: false,
      statusCode: 404,
      message: "Repository was not found.",
    };
  }

  if (record.status !== "completed" || !record.flatTree) {
    return {
      ok: false,
      statusCode: 409,
      message: "Repository file tree is not ready.",
    };
  }

  const files = await Promise.all(
    validation.data.map((filePath) =>
      fetchRepositoryFileContentFromRecord(record, filePath),
    ),
  );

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

    if (file.repositoryId !== repositoryId) {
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

async function fetchRepositoryFileContentFromRecord(
  record: RepositoryRecord,
  filePath: string,
): Promise<RepositoryFileContentResult> {
  const entry = record.flatTree?.find((item) => item.path === filePath);
  if (!entry) {
    return fileFailure(filePath, "File not found in repository.");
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

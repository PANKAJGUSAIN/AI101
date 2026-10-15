import type {
  GitHubRepositoryCommitApiResponse,
  GitHubBlobApiResponse,
  GitHubRepositoryApiResponse,
  GitHubRepositoryTreeApiResponse,
  RepositoryMetadataResult,
  RepositoryTreeResult,
  RepositoryTreeShaResult,
  GitHubBlobResult,
} from "./types";

export function repositoryTreeFailure(
  statusCode: 404 | 429 | 502,
  message: string,
): RepositoryTreeResult {
  return { ok: false, statusCode, message };
}

export function treeShaFailure(
  statusCode: 404 | 429 | 502,
  message: string,
): RepositoryTreeShaResult {
  return { ok: false, statusCode, message };
}

export function metadataFailure(
  statusCode: 404 | 429 | 502,
  message: string,
): RepositoryMetadataResult {
  return { ok: false, statusCode, message };
}

export function blobFailure(
  statusCode: 404 | 429 | 502,
  message: string,
): GitHubBlobResult {
  return { ok: false, statusCode, message };
}

export function isGitHubBlobApiResponse(
  value: unknown,
): value is GitHubBlobApiResponse {
  return (
    isRecord(value) &&
    typeof value.content === "string" &&
    value.encoding === "base64"
  );
}

export function isGitHubRepositoryCommitApiResponse(
  value: unknown,
): value is GitHubRepositoryCommitApiResponse {
  return (
    isRecord(value) &&
    isRecord(value.commit) &&
    isRecord(value.commit.tree) &&
    typeof value.commit.tree.sha === "string" &&
    value.commit.tree.sha.length > 0
  );
}

export function isGitHubRepositoryTreeApiResponse(
  value: unknown,
): value is GitHubRepositoryTreeApiResponse {
  return (
    isRecord(value) &&
    Array.isArray(value.tree) &&
    value.tree.every(isGitHubRepositoryTreeEntry) &&
    typeof value.truncated === "boolean"
  );
}

export function isGitHubRepositoryApiResponse(
  value: unknown,
): value is GitHubRepositoryApiResponse {
  return (
    isRecord(value) &&
    typeof value.name === "string" &&
    typeof value.full_name === "string" &&
    (value.description === null || typeof value.description === "string") &&
    typeof value.default_branch === "string" &&
    (value.language === null || typeof value.language === "string") &&
    typeof value.stargazers_count === "number" &&
    typeof value.forks_count === "number" &&
    typeof value.visibility === "string" &&
    typeof value.html_url === "string"
  );
}

function isGitHubRepositoryTreeEntry(
  value: unknown,
): value is GitHubRepositoryTreeApiResponse["tree"][number] {
  return (
    isRecord(value) &&
    typeof value.path === "string" &&
    value.path.length > 0 &&
    (value.type === "blob" || value.type === "tree") &&
    typeof value.sha === "string" &&
    value.sha.length > 0 &&
    (value.size === undefined ||
      (typeof value.size === "number" &&
        Number.isFinite(value.size) &&
        value.size >= 0))
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

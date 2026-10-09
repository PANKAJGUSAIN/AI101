import type {
  GitHubRepositoryCommitApiResponse,
  GitHubRepositoryApiResponse,
  RepositoryMetadataResult,
  RepositoryTreeShaResult,
} from "./types";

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

import {
  isGitHubRepositoryApiResponse,
  isGitHubRepositoryCommitApiResponse,
  metadataFailure,
  treeShaFailure,
} from "./helper";
import type {
  RepositoryMetadata,
  RepositoryMetadataResult,
  RepositoryTreeShaResult,
} from "./types";

export async function fetchGitHubRepositoryTreeSha(
  owner: string,
  repository: string,
  defaultBranch: string,
): Promise<RepositoryTreeShaResult> {
  let response: Response;
  try {
    response = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}/commits/${encodeURIComponent(defaultBranch)}`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          "User-Agent": "RepoMind",
        },
      },
    );
  } catch {
    return treeShaFailure(
      502,
      "Unable to reach the GitHub API. Please try again later.",
    );
  }

  if (response.status === 404) {
    return treeShaFailure(
      404,
      "GitHub repository commit was not found or is inaccessible.",
    );
  }

  if (response.status === 403 || response.status === 429) {
    return treeShaFailure(
      429,
      "GitHub API rate limit exceeded. Please try again later.",
    );
  }

  if (!response.ok) {
    return treeShaFailure(
      502,
      "GitHub API request failed. Please try again later.",
    );
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return treeShaFailure(502, "GitHub API returned an invalid response.");
  }

  if (!isGitHubRepositoryCommitApiResponse(data)) {
    return treeShaFailure(
      502,
      "GitHub API returned an invalid commit response.",
    );
  }

  return { ok: true, data: { treeSha: data.commit.tree.sha } };
}

export async function fetchGitHubRepositoryMetadata(
  owner: string,
  repository: string,
): Promise<RepositoryMetadataResult> {
  let response: Response;
  try {
    response = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          "User-Agent": "RepoMind",
        },
      },
    );
  } catch {
    return metadataFailure(
      502,
      "Unable to reach the GitHub API. Please try again later.",
    );
  }

  if (response.status === 404) {
    return metadataFailure(
      404,
      "GitHub repository was not found or is inaccessible.",
    );
  }

  if (response.status === 403 || response.status === 429) {
    return metadataFailure(
      429,
      "GitHub API rate limit exceeded. Please try again later.",
    );
  }

  if (!response.ok) {
    return metadataFailure(
      502,
      "GitHub API request failed. Please try again later.",
    );
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return metadataFailure(502, "GitHub API returned an invalid response.");
  }

  if (!isGitHubRepositoryApiResponse(data)) {
    return metadataFailure(502, "GitHub API returned an invalid response.");
  }

  const metadata: RepositoryMetadata = {
    name: data.name,
    fullName: data.full_name,
    description: data.description,
    defaultBranch: data.default_branch,
    language: data.language,
    stargazersCount: data.stargazers_count,
    forksCount: data.forks_count,
    visibility: data.visibility,
    htmlUrl: data.html_url,
  };

  return { ok: true, data: metadata };
}

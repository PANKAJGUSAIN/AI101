import { Buffer } from "node:buffer";

import {
  blobFailure,
  isGitHubBlobApiResponse,
  isGitHubRepositoryApiResponse,
  isGitHubRepositoryCommitApiResponse,
  isGitHubRepositoryTreeApiResponse,
  metadataFailure,
  repositoryTreeFailure,
  treeShaFailure,
} from "./helper";
import type {
  GitHubBlobResult,
  RepositoryMetadata,
  RepositoryMetadataResult,
  RepositoryTreeResult,
  RepositoryTreeShaResult,
} from "./types";

export async function fetchGitHubBlob(
  owner: string,
  repository: string,
  sha: string,
): Promise<GitHubBlobResult> {
  let response: Response;
  try {
    response = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}/git/blobs/${encodeURIComponent(sha)}`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          "User-Agent": "RepoMind",
        },
      },
    );
  } catch {
    return blobFailure(
      502,
      "Unable to reach the GitHub API. Please try again later.",
    );
  }

  if (response.status === 404) {
    return blobFailure(
      404,
      "GitHub repository blob was not found or is inaccessible.",
    );
  }

  if (response.status === 403 || response.status === 429) {
    return blobFailure(
      429,
      "GitHub API rate limit exceeded. Please try again later.",
    );
  }

  if (!response.ok) {
    return blobFailure(
      502,
      "GitHub API request failed. Please try again later.",
    );
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return blobFailure(502, "GitHub API returned an invalid response.");
  }

  if (!isGitHubBlobApiResponse(data)) {
    return blobFailure(
      502,
      "GitHub API returned an invalid blob response.",
    );
  }

  return {
    ok: true,
    data: {
      content: Buffer.from(data.content, "base64").toString("utf8"),
    },
  };
}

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

export async function fetchGitHubRepositoryTree(
  owner: string,
  repository: string,
  treeSha: string,
): Promise<RepositoryTreeResult> {
  let response: Response;
  try {
    response = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}/git/trees/${encodeURIComponent(treeSha)}?recursive=1`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          "User-Agent": "RepoMind",
        },
      },
    );
  } catch {
    return repositoryTreeFailure(
      502,
      "Unable to reach the GitHub API. Please try again later.",
    );
  }

  if (response.status === 404) {
    return repositoryTreeFailure(
      404,
      "GitHub repository tree was not found or is inaccessible.",
    );
  }

  if (response.status === 403 || response.status === 429) {
    return repositoryTreeFailure(
      429,
      "GitHub API rate limit exceeded. Please try again later.",
    );
  }

  if (!response.ok) {
    return repositoryTreeFailure(
      502,
      "GitHub API request failed. Please try again later.",
    );
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return repositoryTreeFailure(
      502,
      "GitHub API returned an invalid response.",
    );
  }

  if (!isGitHubRepositoryTreeApiResponse(data)) {
    return repositoryTreeFailure(
      502,
      "GitHub API returned an invalid repository tree response.",
    );
  }

  return {
    ok: true,
    data: {
      tree: data.tree,
      truncated: data.truncated,
    },
  };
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

import { Buffer } from "node:buffer";

import { requestGitHub } from "./client";
import {
  githubFailure,
  isGitHubBlobApiResponse,
  isGitHubRepositoryApiResponse,
  isGitHubRepositoryCommitApiResponse,
  isGitHubRepositoryTreeApiResponse,
} from "./helper";

import { githubMessages } from "./constants";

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
  const result = await requestGitHub(
    owner,
    repository,
    `/git/blobs/${encodeURIComponent(sha)}`,
    "GitHub repository blob was not found or is inaccessible.",
  );
  if (!result.ok) return result;

  const { data } = result;
  if (!isGitHubBlobApiResponse(data)) {
    return githubFailure(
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
  const result = await requestGitHub(
    owner,
    repository,
    `/commits/${encodeURIComponent(defaultBranch)}`,
    "GitHub repository commit was not found or is inaccessible.",
  );
  if (!result.ok) return result;

  const { data } = result;
  if (!isGitHubRepositoryCommitApiResponse(data)) {
    return githubFailure(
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
  const result = await requestGitHub(
    owner,
    repository,
    `/git/trees/${encodeURIComponent(treeSha)}?recursive=1`,
    "GitHub repository tree was not found or is inaccessible.",
  );
  if (!result.ok) return result;

  const { data } = result;
  if (!isGitHubRepositoryTreeApiResponse(data)) {
    return githubFailure(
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
  const result = await requestGitHub(
    owner,
    repository,
    "",
    "GitHub repository was not found or is inaccessible.",
  );
  if (!result.ok) return result;

  const { data } = result;
  if (!isGitHubRepositoryApiResponse(data)) {
    return githubFailure(502, githubMessages.invalid);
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

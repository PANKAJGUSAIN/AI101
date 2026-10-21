import type { Buffer } from "node:buffer";

export interface GitHubRepositoryApiResponse {
  name: string;
  full_name: string;
  description: string | null;
  default_branch: string;
  language: string | null;
  stargazers_count: number;
  forks_count: number;
  visibility: string;
  html_url: string;
}

export interface GitHubRepositoryCommitApiResponse {
  commit: {
    tree: {
      sha: string;
    };
  };
}

export interface GitHubBlobApiResponse {
  content: string;
  encoding: string;
}

export interface GitHubBlob {
  content: string;
}

export interface GitHubBlobBytes {
  bytes: Buffer;
}

export interface RepositoryMetadata {
  name: string;
  fullName: string;
  description: string | null;
  defaultBranch: string;
  language: string | null;
  stargazersCount: number;
  forksCount: number;
  visibility: string;
  htmlUrl: string;
}

export interface RepositoryTreeSha {
  treeSha: string;
}

export interface RepositoryTreeEntry {
  path: string;
  type: "blob" | "tree";
  sha: string;
  size?: number;
}

export interface RepositoryTree {
  tree: RepositoryTreeEntry[];
  truncated: boolean;
}

export type GitHubRepositoryTreeApiResponse = RepositoryTree;

export type GitHubErrorStatus = 403 | 404 | 429 | 502;

export type GitHubResult<T> =
  | { ok: true; data: T }
  | { ok: false; statusCode: GitHubErrorStatus; message: string };

export type RepositoryMetadataResult = GitHubResult<RepositoryMetadata>;
export type RepositoryTreeShaResult = GitHubResult<RepositoryTreeSha>;
export type RepositoryTreeResult = GitHubResult<RepositoryTree>;
export type GitHubBlobResult = GitHubResult<GitHubBlob>;
export type GitHubBlobBytesResult = GitHubResult<GitHubBlobBytes>;

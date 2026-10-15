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

export type RepositoryMetadataResult =
  | { ok: true; data: RepositoryMetadata }
  | { ok: false; statusCode: 404 | 429 | 502; message: string };

export type RepositoryTreeShaResult =
  | { ok: true; data: RepositoryTreeSha }
  | { ok: false; statusCode: 404 | 429 | 502; message: string };

export type RepositoryTreeResult =
  | { ok: true; data: RepositoryTree }
  | { ok: false; statusCode: 404 | 429 | 502; message: string };

export type GitHubBlobResult =
  | { ok: true; data: GitHubBlob }
  | { ok: false; statusCode: 404 | 429 | 502; message: string };

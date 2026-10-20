export const GITHUB_API = {
  baseUrl: "https://api.github.com/repos",
  timeoutMs: 30_000,
  headers: {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "RepoMind",
  },
} as const;

export const githubMessages = {
  unavailable: "Unable to reach the GitHub API. Please try again later.",
  timeout: "GitHub API request timed out. Please try again later.",
  invalid: "GitHub API returned an invalid response.",
  forbidden: "GitHub denied access to this resource.",
  limited: "GitHub API rate limit exceeded. Please try again later.",
  failed: "GitHub API request failed. Please try again later.",
} as const;

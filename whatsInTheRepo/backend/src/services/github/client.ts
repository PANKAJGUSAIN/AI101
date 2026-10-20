import { githubFailure } from "./helper";

import type { GitHubResult } from "./types";

export async function requestGitHub(
  owner: string,
  repository: string,
  suffix: string,
  notFoundMessage: string,
): Promise<GitHubResult<unknown>> {
  let response: Response;
  try {
    response = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}${suffix}`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          "User-Agent": "RepoMind",
        },
      },
    );
  } catch {
    return githubFailure(
      502,
      "Unable to reach the GitHub API. Please try again later.",
    );
  }

  if (response.status === 404) {
    return githubFailure(404, notFoundMessage);
  }

  if (response.status === 403 || response.status === 429) {
    return githubFailure(
      429,
      "GitHub API rate limit exceeded. Please try again later.",
    );
  }

  if (!response.ok) {
    return githubFailure(
      502,
      "GitHub API request failed. Please try again later.",
    );
  }

  try {
    return { ok: true, data: await response.json() };
  } catch {
    return githubFailure(502, "GitHub API returned an invalid response.");
  }
}

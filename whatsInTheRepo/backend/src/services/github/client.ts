import { isRecord } from "../../utils/validation";
import { githubFailure } from "./helper";

import { GITHUB_API, githubMessages } from "./constants";

import type { GitHubResult } from "./types";

async function isRateLimited(response: Response): Promise<boolean> {
  if (
    response.headers.get("x-ratelimit-remaining") === "0" ||
    response.headers.has("retry-after")
  ) {
    return true;
  }

  // Secondary limits can arrive as a 403 with only a message in the body.
  const body: unknown = await response.json().catch(() => null);

  return isRecord(body) && typeof body.message === "string" && /rate limit/i.test(body.message);
}

export async function requestGitHub(
  owner: string,
  repository: string,
  suffix: string,
  notFoundMessage: string,
): Promise<GitHubResult<unknown>> {
  const signal = AbortSignal.timeout(GITHUB_API.timeoutMs);
  const url = `${GITHUB_API.baseUrl}/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}${suffix}`;
  let response: Response | undefined;

  try {
    response = await fetch(url, { headers: GITHUB_API.headers, signal });
    if (response.status === 404) {
      return githubFailure(404, notFoundMessage);
    }

    if (response.status === 403) {
      const limited = await isRateLimited(response);

      signal.throwIfAborted();

      return limited
        ? githubFailure(429, githubMessages.limited)
        : githubFailure(403, githubMessages.forbidden);
    }

    if (response.status === 429) {
      return githubFailure(429, githubMessages.limited);
    }

    if (!response.ok) {
      console.error(githubMessages.failed, { status: response.status });

      return githubFailure(502, githubMessages.failed);
    }

    return { ok: true, data: await response.json() };
  } catch {
    const responseError = response ? githubMessages.invalid : githubMessages.unavailable;
    const message = signal.aborted ? githubMessages.timeout : responseError;

    console.error(message, { status: response?.status });

    return githubFailure(502, message);
  }
}

import assert from "node:assert/strict";
import { test } from "node:test";

import { requestGitHub } from "../src/services/github/client";

const request = () => requestGitHub("owner", "repo", "", "Repository missing.");

for (const [label, status, headers, message, expected] of [
  ["permission denied", 403, {}, "Resource not accessible", 403],
  ["primary limit", 403, { "x-ratelimit-remaining": "0" }, "", 429],
  ["retry delay", 403, { "retry-after": "60" }, "", 429],
  ["secondary limit", 403, {}, "You have exceeded a secondary rate limit.", 429],
  ["explicit rate limit", 429, {}, "", 429],
] as const) {
  test(`classifies GitHub ${label} without exposing provider details`, async (t) => {
    t.mock.method(global, "fetch", async () =>
      Response.json({ message, details: "sensitive" }, { status, headers }),
    );
    assert.deepEqual(await request(), {
      ok: false,
      statusCode: expected,
      message:
        expected === 403
          ? "GitHub denied access to this resource."
          : "GitHub API rate limit exceeded. Please try again later.",
    });
  });
}

for (const phase of ["fetch", "body"]) {
  test(`handles GitHub timeout during ${phase} without logging request details`, async (t) => {
    const controller = new AbortController();
    const timeout = t.mock.method(AbortSignal, "timeout", () => controller.signal);
    const log = t.mock.method(console, "error", () => {});
    let receivedSignal: AbortSignal | null | undefined;

    function abort(): never {
      controller.abort(new Error("sensitive"));
      throw controller.signal.reason;
    }

    t.mock.method(global, "fetch", async (_url: string, init: RequestInit) => {
      receivedSignal = init.signal;
      if (phase === "fetch") {
        abort();
      }

      return { status: 200, ok: true, json: async () => abort() };
    });

    assert.deepEqual(await request(), {
      ok: false,
      statusCode: 502,
      message: "GitHub API request timed out. Please try again later.",
    });
    assert.equal(timeout.mock.calls[0].arguments[0], 30_000);
    assert.equal(receivedSignal, controller.signal);
    assert.deepEqual(log.mock.calls[0].arguments, [
      "GitHub API request timed out. Please try again later.",
      { status: phase === "fetch" ? undefined : 200 },
    ]);
  });
}

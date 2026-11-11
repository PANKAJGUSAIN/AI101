import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { test } from "node:test";

import { fetchGitHubBlob, fetchGitHubBlobBytes } from "../src/services/github";

import type { TestContext } from "node:test";
import type { GitHubBlobBytesResult } from "../src/services/github";

function mockBlob(t: TestContext, response: () => Response): void {
  t.mock.method(global, "fetch", async () => response());
}

function blobResponse(content: string, encoding = "base64"): Response {
  return Response.json({ content, encoding });
}

function rawBytes(result: GitHubBlobBytesResult): Buffer {
  assert.ok(result.ok);
  assert.ok(Buffer.isBuffer(result.data.bytes));

  return result.data.bytes;
}

test("retrieves raw bytes from Base64 and preserves the GitHub request contract", async (t) => {
  const expected = Buffer.from([0x01, 0x80, 0xff, 0x00, 0x61]);
  const encoded = expected
    .toString("base64")
    .match(/.{1,4}/g)
    ?.join("\n");

  assert.ok(encoded);
  const fetch = t.mock.method(
    global,
    "fetch",
    async (url: string | URL | Request, init?: RequestInit) => {
      assert.equal(url, "https://api.github.com/repos/owner/repo/git/blobs/sha%2Fwith%20space");
      assert.ok(init);
      assert.deepEqual(init.headers, {
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "RepoMind",
      });
      assert.ok(init.signal instanceof AbortSignal);

      return blobResponse(encoded);
    },
  );

  assert.deepEqual(
    rawBytes(await fetchGitHubBlobBytes("owner", "repo", "sha/with space")),
    expected,
  );
  assert.equal(fetch.mock.callCount(), 1);
});

test("preserves Unicode bytes and the existing UTF-8 text result", async (t) => {
  const text = "const greeting = 'héllo 🌍'; // 你好\n";
  const expected = Buffer.from(text, "utf8");

  mockBlob(t, () => blobResponse(expected.toString("base64")));

  assert.deepEqual(rawBytes(await fetchGitHubBlobBytes("owner", "repo", "sha")), expected);
  assert.deepEqual(await fetchGitHubBlob("owner", "repo", "sha"), {
    ok: true,
    data: { content: text },
  });
});

test("preserves invalid UTF-8 bytes while text retrieval keeps replacement behavior", async (t) => {
  const expected = Buffer.from([0xc3, 0x28, 0xff]);

  mockBlob(t, () => blobResponse(expected.toString("base64")));

  assert.deepEqual(rawBytes(await fetchGitHubBlobBytes("owner", "repo", "sha")), expected);
  assert.deepEqual(await fetchGitHubBlob("owner", "repo", "sha"), {
    ok: true,
    data: { content: "\ufffd(\ufffd" },
  });
});

test("preserves null bytes in raw and text retrieval", async (t) => {
  const expected = Buffer.from([0x61, 0x00, 0x62]);

  mockBlob(t, () => blobResponse(expected.toString("base64")));

  assert.deepEqual(rawBytes(await fetchGitHubBlobBytes("owner", "repo", "sha")), expected);
  assert.deepEqual(await fetchGitHubBlob("owner", "repo", "sha"), {
    ok: true,
    data: { content: "a\u0000b" },
  });
});

test("returns an empty Buffer and preserves the empty text contract", async (t) => {
  mockBlob(t, () => blobResponse(""));

  assert.deepEqual(rawBytes(await fetchGitHubBlobBytes("owner", "repo", "sha")), Buffer.alloc(0));
  assert.deepEqual(await fetchGitHubBlob("owner", "repo", "sha"), {
    ok: true,
    data: { content: "" },
  });
});

for (const [label, status, headers, message, expectedStatus, expectedMessage] of [
  [
    "not found",
    404,
    {},
    "sensitive",
    404,
    "GitHub repository blob was not found or is inaccessible.",
  ],
  ["access denied", 403, {}, "sensitive", 403, "GitHub denied access to this resource."],
  [
    "rate limited",
    429,
    {},
    "sensitive",
    429,
    "GitHub API rate limit exceeded. Please try again later.",
  ],
  [
    "secondary rate limit",
    403,
    {},
    "You have exceeded a secondary rate limit.",
    429,
    "GitHub API rate limit exceeded. Please try again later.",
  ],
  ["server error", 500, {}, "sensitive", 502, "GitHub API request failed. Please try again later."],
] as const) {
  test(`preserves GitHub ${label} failures for both retrieval modes`, async (t) => {
    t.mock.method(console, "error", () => {});
    mockBlob(t, () => Response.json({ message, details: "sensitive" }, { status, headers }));
    const expected = { ok: false, statusCode: expectedStatus, message: expectedMessage };

    assert.deepEqual(await fetchGitHubBlobBytes("owner", "repo", "sha"), expected);
    assert.deepEqual(await fetchGitHubBlob("owner", "repo", "sha"), expected);
  });
}

test("preserves unavailable GitHub failures for both retrieval modes", async (t) => {
  t.mock.method(console, "error", () => {});
  t.mock.method(global, "fetch", async () => {
    throw new Error("sensitive");
  });
  const expected = {
    ok: false,
    statusCode: 502,
    message: "Unable to reach the GitHub API. Please try again later.",
  };

  assert.deepEqual(await fetchGitHubBlobBytes("owner", "repo", "sha"), expected);
  assert.deepEqual(await fetchGitHubBlob("owner", "repo", "sha"), expected);
});

test("rejects malformed blob responses for both retrieval modes", async (t) => {
  t.mock.method(console, "error", () => {});
  const invalidResponses = [
    () => Response.json(null),
    () => Response.json({ content: 42, encoding: "base64" }),
    () => Response.json({ encoding: "base64" }),
    () => blobResponse("YWJj", "utf-8"),
  ];
  let response = invalidResponses[0];

  mockBlob(t, () => response());
  for (const invalid of invalidResponses) {
    response = invalid;
    const expected = {
      ok: false,
      statusCode: 502,
      message: "GitHub API returned an invalid blob response.",
    };

    assert.deepEqual(await fetchGitHubBlobBytes("owner", "repo", "sha"), expected);
    assert.deepEqual(await fetchGitHubBlob("owner", "repo", "sha"), expected);
  }

  response = () => new Response("{", { status: 200 });
  const expected = {
    ok: false,
    statusCode: 502,
    message: "GitHub API returned an invalid response.",
  };

  assert.deepEqual(await fetchGitHubBlobBytes("owner", "repo", "sha"), expected);
  assert.deepEqual(await fetchGitHubBlob("owner", "repo", "sha"), expected);
});

/** @jest-environment node */

import { afterEach, expect, it, jest } from "@jest/globals";

import { streamGenerateResponse } from "./api";

afterEach(() => {
  jest.restoreAllMocks();
});

it("decodes UTF-8 characters split across streamed chunks", async () => {
  const encoded = new TextEncoder().encode("Hello 🌍");
  const chunks = [
    encoded.slice(0, 7),
    encoded.slice(7, 9),
    encoded.slice(9),
  ];
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      chunks.forEach((chunk) => controller.enqueue(chunk));
      controller.close();
    },
  });
  const fetchMock = jest
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(new Response(body, { status: 200 }));
  const onChunk = jest.fn<(chunk: string) => void>();

  await streamGenerateResponse(
    "Say hello",
    new AbortController().signal,
    onChunk,
  );

  expect(fetchMock).toHaveBeenCalledWith(
    "http://localhost:5000/api/generate/stream",
    expect.objectContaining({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: "Say hello" }),
    }),
  );
  expect(onChunk.mock.calls.flat().join("")).toBe("Hello 🌍");
});

it("reports API errors without trying to read them as a successful stream", async () => {
  jest
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(
      Response.json({ error: "Prompt is required." }, { status: 400 }),
    );

  await expect(
    streamGenerateResponse(" ", new AbortController().signal, jest.fn()),
  ).rejects.toThrow("Prompt is required.");
});

it("reports a missing successful response body", async () => {
  jest
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(new Response(null, { status: 200 }));

  await expect(
    streamGenerateResponse("Say hello", new AbortController().signal, jest.fn()),
  ).rejects.toThrow("The backend did not return a readable response stream.");
});

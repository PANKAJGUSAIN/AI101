import "@testing-library/jest-dom/jest-globals";

import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, jest } from "@jest/globals";

import App from "./App";
import { streamGenerateResponse } from "./api";

jest.mock("./api", () => ({
  streamGenerateResponse: jest.fn(),
}));

const mockStreamGenerateResponse = jest.mocked(streamGenerateResponse);

beforeEach(() => {
  mockStreamGenerateResponse.mockReset();
});

it("shows response chunks as they arrive and keeps them separate from the prompt", async () => {
  let finishStream: () => void = () => undefined;
  let requestSignal: AbortSignal | undefined;
  mockStreamGenerateResponse.mockImplementation(
    async (_prompt, signal, onChunk) => {
      requestSignal = signal;
      onChunk("First chunk. ");
      await new Promise<void>((resolve) => {
        finishStream = resolve;
      });
      onChunk("Final chunk.");
    },
  );

  render(<App />);
  fireEvent.change(screen.getByLabelText("Your instruction"), {
    target: { value: "Explain prompt engineering." },
  });
  fireEvent.click(screen.getByRole("button", { name: /Generate prompt/ }));

  expect(mockStreamGenerateResponse).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Generate response" }));
  expect(mockStreamGenerateResponse).toHaveBeenCalledWith(
    expect.stringContaining("## Task\nExplain prompt engineering."),
    expect.any(AbortSignal),
    expect.any(Function),
  );

  const responseRegion = screen.getByRole("region", { name: "LLM response" });
  expect(responseRegion.querySelector(".response-output > pre")?.textContent)
    .toBe("First chunk. ");
  expect(
    screen.getByRole("button", { name: "Generating..." }),
  ).toBeDisabled();

  await act(async () => {
    finishStream();
  });

  expect(responseRegion.querySelector(".response-output > pre")?.textContent)
    .toBe("First chunk. Final chunk.");
  expect(
    screen.getByRole("region", { name: "Prompt preview" }).textContent,
  ).not.toContain("First chunk.");
  const promptPreview = screen
    .getByRole("region", { name: "Prompt preview" })
    .querySelector(".prompt-output > pre");
  expect(promptPreview?.textContent).toContain(
    "## Task\nExplain prompt engineering.",
  );
  expect(requestSignal?.aborted).toBe(false);
});

it("cancels the stream and keeps any chunks already received", async () => {
  let finishStream: () => void = () => undefined;
  let requestSignal: AbortSignal | undefined;
  mockStreamGenerateResponse.mockImplementation(
    async (_prompt, signal, onChunk) => {
      requestSignal = signal;
      onChunk("Partial response");
      await new Promise<void>((resolve) => {
        finishStream = resolve;
      });
      onChunk(" should not be appended");
    },
  );

  render(<App />);
  fireEvent.change(screen.getByLabelText("Your instruction"), {
    target: { value: "Explain prompt engineering." },
  });
  fireEvent.click(screen.getByRole("button", { name: /Generate prompt/ }));
  fireEvent.click(screen.getByRole("button", { name: "Generate response" }));
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

  expect(requestSignal?.aborted).toBe(true);
  expect(
    screen.getByRole("region", { name: "LLM response" }).textContent,
  ).toContain("Partial response");
  expect(await screen.findByText(/Generation cancelled/)).toBeInTheDocument();

  await act(async () => {
    finishStream();
  });

  expect(
    screen.getByRole("region", { name: "LLM response" }).textContent,
  ).not.toContain("should not be appended");
});

it("shows a useful error when response generation fails", async () => {
  mockStreamGenerateResponse.mockRejectedValue(
    new Error("Gemini could not generate a response."),
  );

  render(<App />);
  fireEvent.change(screen.getByLabelText("Your instruction"), {
    target: { value: "Explain prompt engineering." },
  });
  fireEvent.click(screen.getByRole("button", { name: /Generate prompt/ }));
  fireEvent.click(screen.getByRole("button", { name: "Generate response" }));

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Gemini could not generate a response.",
  );
});

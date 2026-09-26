import "@testing-library/jest-dom/jest-globals";

import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, jest } from "@jest/globals";

import App from "./App";
import { generateResponse } from "./api";

jest.mock("./api", () => ({
  generateResponse: jest.fn(),
}));

const mockGenerateResponse = jest.mocked(generateResponse);

beforeEach(() => {
  mockGenerateResponse.mockReset();
});

it("sends the assembled prompt, shows the response, and blocks duplicate submissions", async () => {
  let resolveResponse: (response: string) => void = () => undefined;
  mockGenerateResponse.mockImplementation(
    () =>
      new Promise((resolve) => {
        resolveResponse = resolve;
      }),
  );

  render(<App />);
  fireEvent.change(screen.getByLabelText("Your instruction"), {
    target: { value: "Explain prompt engineering." },
  });
  fireEvent.click(screen.getByRole("button", { name: /Generate prompt/ }));

  expect(mockGenerateResponse).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Generate response" }));
  expect(mockGenerateResponse).toHaveBeenCalledWith(
    expect.stringContaining("## Task\nExplain prompt engineering."),
    expect.any(AbortSignal),
  );
  expect(
    screen.getByRole("button", { name: "Generating..." }),
  ).toBeDisabled();

  await act(async () => {
    resolveResponse("It is the practice of writing effective instructions for AI.");
  });

  const responseOutput = screen
    .getByRole("region", { name: "LLM response" })
    .querySelector(".response-output > pre");
  expect(responseOutput?.textContent).toBe(
    "It is the practice of writing effective instructions for AI.",
  );
  expect(
    screen.getByRole("region", { name: "Prompt preview" }).textContent,
  ).not.toContain("It is the practice of writing effective instructions for AI.");
  const promptPreview = screen
    .getByRole("region", { name: "Prompt preview" })
    .querySelector(".prompt-output > pre");
  expect(promptPreview?.textContent).toContain(
    "## Task\nExplain prompt engineering.",
  );
});

it("shows a useful error when response generation fails", async () => {
  mockGenerateResponse.mockRejectedValue(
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

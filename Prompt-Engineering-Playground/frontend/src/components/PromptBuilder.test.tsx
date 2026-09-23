import "@testing-library/jest-dom/jest-globals";

import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, jest } from "@jest/globals";

import PromptBuilder from "./PromptBuilder";

import type { PromptBuilderProps, Technique } from "../types";

function createProps(
  technique: Technique,
  exampleCount = 2,
): PromptBuilderProps {
  return {
    inputs: {
      task: "",
      context: "",
      role: "",
      technique,
      examples: Array.from({ length: exampleCount }, () => ({
        input: "",
        output: "",
      })),
      constraints: "",
    },
    onInputChange: () => undefined,
    onExampleChange: () => undefined,
    onAddExample: jest.fn(),
    onRemoveExample: jest.fn(),
    onGenerate: () => undefined,
    onReset: () => undefined,
  };
}

it("shows one example pair for the One-shot technique", () => {
  render(<PromptBuilder {...createProps("one-shot")} />);

  expect(screen.getAllByLabelText("Example Input")).toHaveLength(1);
  expect(screen.getByLabelText("Expected Output")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Add example" }),
  ).not.toBeInTheDocument();
});

it("lets Few-shot users add examples and remove added examples", () => {
  const props = createProps("few-shot", 3);

  render(<PromptBuilder {...props} />);

  expect(screen.getAllByLabelText("Example Input")).toHaveLength(3);
  fireEvent.click(screen.getByRole("button", { name: "Add example" }));
  expect(props.onAddExample).toHaveBeenCalledTimes(1);

  fireEvent.click(screen.getByRole("button", { name: "Remove example 3" }));
  expect(props.onRemoveExample).toHaveBeenCalledWith(2);
});

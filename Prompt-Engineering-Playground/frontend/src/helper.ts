import type { PromptInputs } from "./types";

export function buildPrompt(inputs: PromptInputs) {
  const sections: string[] = [];

  if (inputs.role.trim()) {
    sections.push(`## Role\nAct as ${inputs.role.trim()}.`);
  }

  sections.push(`## Task\n${inputs.task.trim()}`);

  if (inputs.context.trim()) {
    sections.push(`## Context\n${inputs.context.trim()}`);
  }

  if (inputs.technique === "one-shot") {
    sections.push(
      "## Example\nInput: [Add an example input]\nOutput: [Add the ideal response]",
    );
    sections.push(
      "Use the example above as a guide for the format and level of detail in your response.",
    );
  } else if (inputs.technique === "few-shot") {
    sections.push(
      "## Examples\n1. Input: [Add an example input]\n   Output: [Add the ideal response]\n\n2. Input: [Add another example input]\n   Output: [Add the ideal response]",
    );
    sections.push(
      "Use the examples above to understand the expected pattern, format, and level of detail.",
    );
  } else if (inputs.technique === "zero-shot") {
    sections.push(
      "Work through the task directly without relying on examples.",
    );
  }

  if (inputs.constraints.trim()) {
    sections.push(`## Constraints\n${inputs.constraints.trim()}`);
  }

  return sections.join("\n\n");
}

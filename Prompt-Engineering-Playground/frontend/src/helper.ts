import type { PromptExample, PromptInputs } from "./types";

const EMPTY_EXAMPLE: PromptExample = { input: "", output: "" };

function formatExample(example: PromptExample) {
  return `Input: ${example.input.trim() || "[Add an example input]"}\nOutput: ${example.output.trim() || "[Add the ideal response]"}`;
}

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
      `## Example\n${formatExample(inputs.examples[0] ?? EMPTY_EXAMPLE)}`,
    );
    sections.push(
      "Use the example above as a guide for the format and level of detail in your response.",
    );
  } else if (inputs.technique === "few-shot") {
    const examples = inputs.examples.length ? inputs.examples : [EMPTY_EXAMPLE];
    sections.push(
      `## Examples\n${examples
        .map((example, index) =>
          formatExample(example)
            .split("\n")
            .map((line, lineIndex) =>
              lineIndex === 0 ? `${index + 1}. ${line}` : `   ${line}`,
            )
            .join("\n"),
        )
        .join("\n\n")}`,
    );
    sections.push(
      "Use the examples above to understand the expected pattern, format, and level of detail.",
    );
  } else if (inputs.technique === "zero-shot") {
    sections.push(
      "No example demonstrations are provided. Complete the task using the instructions and context.",
    );
  }

  if (inputs.constraints.trim()) {
    sections.push(`## Constraints\n${inputs.constraints.trim()}`);
  }

  return sections.join("\n\n");
}

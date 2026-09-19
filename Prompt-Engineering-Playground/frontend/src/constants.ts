import type { PromptInputs, Technique } from "./types";

export const INITIAL_INPUTS: PromptInputs = {
  task: "",
  context: "",
  role: "",
  technique: "zero-shot",
  examples: [
    { input: "", output: "" },
    { input: "", output: "" },
  ],
  constraints: "",
};

export const TECHNIQUE_NAMES: Record<Technique, string> = {
  "zero-shot": "Zero-shot",
  "one-shot": "One-shot",
  "few-shot": "Few-shot",
  "role-based": "Role-based",
};

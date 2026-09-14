import type { FormEvent, ReactNode } from "react";

export type Technique = "zero-shot" | "one-shot" | "few-shot" | "role-based";

export type PromptInputs = {
  task: string;
  context: string;
  role: string;
  technique: Technique;
  constraints: string;
};

export type FieldProps = {
  id: string;
  label: string;
  hint?: string;
  children: ReactNode;
};

export type InputChangeHandler = <K extends keyof PromptInputs>(
  key: K,
  value: PromptInputs[K],
) => void;

export type PromptBuilderProps = {
  inputs: PromptInputs;
  onInputChange: InputChangeHandler;
  onGenerate: (event: FormEvent<HTMLFormElement>) => void;
  onReset: () => void;
};

export type PromptPreviewProps = {
  generatedPrompt: string;
  technique: Technique;
  copyStatus: string;
  onCopy: () => void;
};

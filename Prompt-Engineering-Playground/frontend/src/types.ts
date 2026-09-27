import type { FormEvent, ReactNode } from "react";

export type Technique = "zero-shot" | "one-shot" | "few-shot" | "role-based";

export type GenerateRequest = {
  prompt: string;
};

export type GenerateResponse = {
  response: string;
};

export type PromptInputs = {
  task: string;
  context: string;
  role: string;
  technique: Technique;
  examples: PromptExample[];
  constraints: string;
};

export type PromptExample = {
  input: string;
  output: string;
};

export type PromptExampleField = keyof PromptExample;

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
  onExampleChange: (
    index: number,
    field: PromptExampleField,
    value: string,
  ) => void;
  onAddExample: () => void;
  onRemoveExample: (index: number) => void;
  onGenerate: (event: FormEvent<HTMLFormElement>) => void;
  onReset: () => void;
};

export type PromptPreviewProps = {
  generatedPrompt: string;
  technique: Technique;
  copyStatus: string;
  onCopy: () => void;
};

export type ResponsePanelProps = {
  canGenerate: boolean;
  generatedResponse: string;
  isGenerating: boolean;
  generationError: string;
  generationStatus: string;
  onGenerateResponse: () => void;
  onCancelResponse: () => void;
};

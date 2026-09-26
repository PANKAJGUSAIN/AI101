import { useRef, useState, type FormEvent } from "react";

import Header from "./components/Header";
import Intro from "./components/Intro";
import PageFooter from "./components/PageFooter";
import PromptBuilder from "./components/PromptBuilder";
import PromptPreview from "./components/PromptPreview";
import ResponsePanel from "./components/ResponsePanel";

import { generateResponse } from "./api";
import { buildPrompt } from "./helper";

import { INITIAL_INPUTS } from "./constants";

import type {
  PromptExampleField,
  PromptInputs,
} from "./types";

import "./App.css";

function App() {
  const [inputs, setInputs] = useState<PromptInputs>(INITIAL_INPUTS);
  const [generatedPrompt, setGeneratedPrompt] = useState("");
  const [generatedResponse, setGeneratedResponse] = useState("");
  const [isGeneratingResponse, setIsGeneratingResponse] = useState(false);
  const [generationError, setGenerationError] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const activeRequestRef = useRef<AbortController | null>(null);

  const updateInput = <K extends keyof PromptInputs>(
    key: K,
    value: PromptInputs[K],
  ) => {
    setInputs((current) => ({ ...current, [key]: value }));
    setCopyStatus("");
  };

  const updateExample = (
    index: number,
    field: PromptExampleField,
    value: string,
  ) => {
    setInputs((current) => ({
      ...current,
      examples: current.examples.map((example, exampleIndex) =>
        exampleIndex === index ? { ...example, [field]: value } : example,
      ),
    }));
    setCopyStatus("");
  };

  const addExample = () => {
    setInputs((current) => ({
      ...current,
      examples: [...current.examples, { input: "", output: "" }],
    }));
    setCopyStatus("");
  };

  const removeExample = (index: number) => {
    setInputs((current) => ({
      ...current,
      examples: current.examples.filter(
        (_, exampleIndex) => exampleIndex !== index,
      ),
    }));
    setCopyStatus("");
  };

  const handleGeneratePrompt = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    activeRequestRef.current?.abort();
    activeRequestRef.current = null;
    setIsGeneratingResponse(false);
    const prompt = buildPrompt(inputs);
    setGeneratedPrompt(prompt);
    setGeneratedResponse("");
    setGenerationError("");
    setCopyStatus("");
  };

  const handleGenerateResponse = async () => {
    if (!generatedPrompt || activeRequestRef.current) {
      return;
    }

    const controller = new AbortController();
    activeRequestRef.current = controller;
    setGeneratedResponse("");
    setIsGeneratingResponse(true);
    setGenerationError("");

    try {
      const response = await generateResponse(
        generatedPrompt,
        controller.signal,
      );
      if (activeRequestRef.current === controller) {
        setGeneratedResponse(response);
      }
    } catch (error) {
      if (controller.signal.aborted) {
        return;
      }
      setGenerationError(
        error instanceof Error
          ? error.message
          : "An unexpected error occurred while generating a response.",
      );
    } finally {
      if (activeRequestRef.current === controller) {
        activeRequestRef.current = null;
        setIsGeneratingResponse(false);
      }
    }
  };

  const handleReset = () => {
    activeRequestRef.current?.abort();
    activeRequestRef.current = null;
    setIsGeneratingResponse(false);
    setInputs(INITIAL_INPUTS);
    setGeneratedPrompt("");
    setGeneratedResponse("");
    setGenerationError("");
    setCopyStatus("");
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(generatedPrompt);
      setCopyStatus("Prompt copied to clipboard.");
    } catch {
      setCopyStatus(
        "Could not copy. Check your browser clipboard permissions.",
      );
    }
  };

  return (
    <main className="app-shell">
      <Header />
      <Intro />
      <div className="workspace">
        <PromptBuilder
          inputs={inputs}
          onInputChange={updateInput}
          onExampleChange={updateExample}
          onAddExample={addExample}
          onRemoveExample={removeExample}
          onGenerate={handleGeneratePrompt}
          onReset={handleReset}
        />
        <PromptPreview
          generatedPrompt={generatedPrompt}
          technique={inputs.technique}
          copyStatus={copyStatus}
          onCopy={handleCopy}
        />
        <ResponsePanel
          canGenerate={Boolean(generatedPrompt)}
          generatedResponse={generatedResponse}
          isGenerating={isGeneratingResponse}
          generationError={generationError}
          onGenerateResponse={handleGenerateResponse}
        />
      </div>
      <PageFooter />
    </main>
  );
}

export default App;

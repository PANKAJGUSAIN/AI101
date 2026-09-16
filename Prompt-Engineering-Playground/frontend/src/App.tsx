import { useState, type FormEvent } from "react";

import Header from "./components/Header";
import Intro from "./components/Intro";
import PageFooter from "./components/PageFooter";
import PromptBuilder from "./components/PromptBuilder";
import PromptPreview from "./components/PromptPreview";

import { buildPrompt } from "./helper";

import { INITIAL_INPUTS } from "./constants";

import type { PromptInputs } from "./types";

import "./App.css";

function App() {
  const [inputs, setInputs] = useState<PromptInputs>(INITIAL_INPUTS);
  const [generatedPrompt, setGeneratedPrompt] = useState("");
  const [copyStatus, setCopyStatus] = useState("");

  const updateInput = <K extends keyof PromptInputs>(
    key: K,
    value: PromptInputs[K],
  ) => {
    setInputs((current) => ({ ...current, [key]: value }));
    setCopyStatus("");
  };

  const handleGenerate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setGeneratedPrompt(buildPrompt(inputs));
    setCopyStatus("");
  };

  const handleReset = () => {
    setInputs(INITIAL_INPUTS);
    setGeneratedPrompt("");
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
          onGenerate={handleGenerate}
          onReset={handleReset}
        />
        <PromptPreview
          generatedPrompt={generatedPrompt}
          technique={inputs.technique}
          copyStatus={copyStatus}
          onCopy={handleCopy}
        />
      </div>
      <PageFooter />
    </main>
  );
}

export default App;

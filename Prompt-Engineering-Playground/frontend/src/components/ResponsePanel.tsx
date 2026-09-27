import type { ResponsePanelProps } from "../types";

function ResponsePanel({
  canGenerate,
  generatedResponse,
  isGenerating,
  generationError,
  generationStatus,
  onGenerateResponse,
  onCancelResponse,
}: ResponsePanelProps) {
  const showEmptyState = !generatedResponse && !isGenerating && !generationError;

  return (
    <section
      className="panel response-panel"
      aria-labelledby="response-title"
      aria-busy={isGenerating}
    >
      <div className="panel-header">
        <div className="panel-title-group">
          <span className="step-number">03</span>
          <div>
            <h2 id="response-title">LLM response</h2>
            <p>Generate a response from Gemini.</p>
          </div>
        </div>
      </div>

      <div className="response-controls">
        <button
          className="button button-primary"
          type="button"
          onClick={onGenerateResponse}
          disabled={!canGenerate || isGenerating}
        >
          {isGenerating ? "Generating..." : "Generate response"}
        </button>
        {isGenerating && (
          <button
            className="button button-quiet"
            type="button"
            onClick={onCancelResponse}
          >
            Cancel
          </button>
        )}
      </div>

      {generatedResponse && (
        <div className="response-output">
          <div className="output-meta">
            <span className="output-badge"><span /> Gemini response</span>
          </div>
          <pre>{generatedResponse}</pre>
        </div>
      )}

      {isGenerating && (
        <p className="generation-status" role="status">
          Gemini is generating a response. Text appears as it arrives...
        </p>
      )}

      {generationStatus && (
        <p className="generation-status" role="status">
          {generationStatus}
        </p>
      )}

      {generationError && (
        <p className="generation-error" role="alert">
          {generationError}
        </p>
      )}

      {showEmptyState && (
        <div className="preview-empty response-empty">
          <h3>{canGenerate ? "Ready when you are" : "Build a prompt first"}</h3>
          <p>
            {canGenerate
              ? "Use Generate response to send your prompt to Gemini."
              : "Generate a prompt first, then request a Gemini response."}
          </p>
        </div>
      )}
    </section>
  );
}

export default ResponsePanel;

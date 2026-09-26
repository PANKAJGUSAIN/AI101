import { TECHNIQUE_NAMES } from "../constants";

import type { PromptPreviewProps } from "../types";

function PromptPreview({
  generatedPrompt,
  technique,
  copyStatus,
  onCopy,
}: PromptPreviewProps) {
  return (
    <section className="panel preview-panel" aria-labelledby="preview-title">
      <div className="panel-header preview-header">
        <div className="panel-title-group">
          <span className="step-number">02</span>
          <div>
            <h2 id="preview-title">Prompt preview</h2>
            <p>Your prompt, ready to use.</p>
          </div>
        </div>
        {generatedPrompt && (
          <button className="copy-button" type="button" onClick={onCopy}>
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <rect x="7" y="7" width="9" height="10" rx="1.5" stroke="currentColor" strokeWidth="1.4" />
              <path d="M13 7V5.5A1.5 1.5 0 0 0 11.5 4h-6A1.5 1.5 0 0 0 4 5.5v7A1.5 1.5 0 0 0 5.5 14H7" stroke="currentColor" strokeWidth="1.4" />
            </svg>
            Copy
          </button>
        )}
      </div>

      {generatedPrompt ? (
        <div className="prompt-output">
          <div className="output-meta">
            <span className="output-badge"><span /> {TECHNIQUE_NAMES[technique]}</span>
            <span>{generatedPrompt.length.toLocaleString()} characters</span>
          </div>
          <pre>{generatedPrompt}</pre>
        </div>
      ) : (
        <div className="preview-empty">
          <div className="empty-graphic" aria-hidden="true">
            <span className="graphic-line graphic-line-one" />
            <span className="graphic-line graphic-line-two" />
            <span className="graphic-line graphic-line-three" />
            <span className="graphic-spark">✳</span>
            <span className="graphic-corner" />
          </div>
          <h3>Your prompt will appear here</h3>
          <p>Fill in your instruction and hit <strong>Generate prompt</strong> to see the assembled result.</p>
          <div className="empty-hint">
            <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M8 2.5v11m-5.5-5.5h11" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
            </svg>
            Start with a clear, specific instruction
          </div>
        </div>
      )}
      <div className="copy-status" role="status" aria-live="polite">{copyStatus}</div>
      <div className="preview-footer">
        <span><span className="footer-lock">⌑</span> Gemini receives prompts only on request; the API key stays server-side</span>
        <span className="footer-mark">PROMPT<span>LAB</span></span>
      </div>
    </section>
  );
}

export default PromptPreview;

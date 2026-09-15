import Field from "./Field";

import { TECHNIQUE_NAMES } from "../constants";

import type { PromptBuilderProps, Technique } from "../types";

function PromptBuilder({
  inputs,
  onInputChange,
  onGenerate,
  onReset,
}: PromptBuilderProps) {
  return (
    <section className="panel builder-panel" aria-labelledby="builder-title">
      <div className="panel-header">
        <div className="panel-title-group">
          <span className="step-number">01</span>
          <div>
            <h2 id="builder-title">Build your prompt</h2>
            <p>Give your AI the right ingredients.</p>
          </div>
        </div>
        <span className="required-note"><span>*</span> Required</span>
      </div>

      <form onSubmit={onGenerate}>
        <Field id="task" label="Your instruction" hint="Required">
          <textarea
            id="task"
            className="input-area task-area"
            placeholder="What do you want the AI to do?"
            value={inputs.task}
            onChange={(event) => onInputChange("task", event.target.value)}
            required
          />
        </Field>

        <Field id="context" label="Context" hint="Optional">
          <textarea
            id="context"
            className="input-area context-area"
            placeholder="Add background, audience, or relevant details..."
            value={inputs.context}
            onChange={(event) => onInputChange("context", event.target.value)}
          />
        </Field>

        <div className="field-row">
          <Field id="role" label="AI role" hint="Optional">
            <input
              id="role"
              className="text-input"
              type="text"
              placeholder="e.g. Senior React Developer"
              value={inputs.role}
              onChange={(event) => onInputChange("role", event.target.value)}
            />
          </Field>
          <Field id="technique" label="Technique">
            <div className="select-wrap">
              <select
                id="technique"
                className="text-input select-input"
                value={inputs.technique}
                onChange={(event) =>
                  onInputChange("technique", event.target.value as Technique)
                }
              >
                {Object.entries(TECHNIQUE_NAMES).map(([value, name]) => (
                  <option key={value} value={value}>{name}</option>
                ))}
              </select>
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="m4 6 4 4 4-4" />
              </svg>
            </div>
          </Field>
        </div>

        <Field id="constraints" label="Constraints & rules" hint="Optional">
          <textarea
            id="constraints"
            className="input-area constraints-area"
            placeholder="Tone, format, length, things to avoid..."
            value={inputs.constraints}
            onChange={(event) => onInputChange("constraints", event.target.value)}
          />
        </Field>

        <div className="form-actions">
          <button className="button button-primary" type="submit">
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path
                d="m10 2.5 1.8 5.2 5.7 2-5.7 2-1.8 5.8-2-5.8-5.5-2 5.5-2 2-5.2Z"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
            </svg>
            Generate prompt
            <span className="button-shortcut">↵</span>
          </button>
          <button className="button button-quiet" type="button" onClick={onReset}>
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path
                d="M3.5 6.5h13M8 6.5V4h4v2.5m-6 0 .7 9h6.6l.7-9"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            Reset
          </button>
        </div>
      </form>
    </section>
  );
}

export default PromptBuilder;

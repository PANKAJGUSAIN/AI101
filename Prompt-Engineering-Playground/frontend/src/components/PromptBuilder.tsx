import Field from "./Field";

import { TECHNIQUE_NAMES } from "../constants";

import type { PromptBuilderProps, Technique } from "../types";

function PromptBuilder({
  inputs,
  onInputChange,
  onExampleChange,
  onAddExample,
  onRemoveExample,
  onGenerate,
  onReset,
}: PromptBuilderProps) {
  const visibleExamples =
    inputs.technique === "one-shot"
      ? inputs.examples.slice(0, 1)
      : inputs.examples;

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

        {(inputs.technique === "one-shot" ||
          inputs.technique === "few-shot") && (
          <div className="examples-section">
            <div className="examples-list">
              {visibleExamples.map((example, index) => (
                <div className="example-component" key={index}>
                  <div className="example-header">
                    <h3 className="example-title">
                      {inputs.technique === "one-shot"
                        ? "Example"
                        : `Example ${index + 1}`}
                    </h3>
                    {inputs.technique === "few-shot" && index >= 2 && (
                      <button
                        className="remove-example-button"
                        type="button"
                        aria-label={`Remove example ${index + 1}`}
                        title={`Remove example ${index + 1}`}
                        onClick={() => onRemoveExample(index)}
                      >
                        <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                          <path
                            d="M3 4.5h10M6 4.5V3h4v1.5m-5.5 0 .6 8h5.8l.6-8M6.5 7v3.5m3-3.5v3.5"
                            stroke="currentColor"
                            strokeWidth="1.2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </button>
                    )}
                  </div>
                  <div className="example-fields">
                    <Field
                      id={`example-input-${index}`}
                      label="Example Input"
                      hint="What question or input should the model learn from?"
                    >
                      <textarea
                        id={`example-input-${index}`}
                        className="input-area example-area"
                        placeholder="Enter an example input..."
                        value={example.input}
                        onChange={(event) =>
                          onExampleChange(index, "input", event.target.value)
                        }
                      />
                    </Field>
                    <Field
                      id={`example-output-${index}`}
                      label="Expected Output"
                      hint="What would an ideal answer look like?"
                    >
                      <textarea
                        id={`example-output-${index}`}
                        className="input-area example-area"
                        placeholder="Enter the ideal response..."
                        value={example.output}
                        onChange={(event) =>
                          onExampleChange(index, "output", event.target.value)
                        }
                      />
                    </Field>
                  </div>
                </div>
              ))}
            </div>
            {inputs.technique === "few-shot" && (
              <button
                className="button button-quiet add-example-button"
                type="button"
                onClick={onAddExample}
              >
                <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path
                    d="M8 3v10M3 8h10"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                </svg>
                Add example
              </button>
            )}
          </div>
        )}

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

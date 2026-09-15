import type { FieldProps } from "../types";

function Field({ id, label, hint, children }: FieldProps) {
  return (
    <div className="field">
      <div className="field-heading">
        <label htmlFor={id}>{label}</label>
        {hint && <span className="field-hint">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

export default Field;

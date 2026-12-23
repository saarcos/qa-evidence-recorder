import { useState, type SubmitEvent } from "react";
import type { StepEvent } from "@/core/model/events";
import {
  hasEditableValue,
  MAX_STEP_TEXT_LENGTH,
  type StepCorrection,
} from "@/core/model/step-correction";

interface StepFormProps {
  step: StepEvent;
  number: number;
  busy: boolean;
  onSave: (correction: StepCorrection) => void;
  onDelete: () => void;
  onCancel: () => void;
}

export function StepForm({ step, number, busy, onSave, onDelete, onCancel }: StepFormProps) {
  const [label, setLabel] = useState(step.label);
  const [value, setValue] = useState(step.value ?? "");
  const editsValue = hasEditableValue(step);
  const lacksValue = editsValue && value.trim() === "";

  function save(event: SubmitEvent): void {
    event.preventDefault();
    onSave({
      label: label.trim(),
      ...(value !== step.value && editsValue && { value: value.trim() }),
    });
  }

  return (
    <form className="fields" aria-label={`Step ${String(number)}`} onSubmit={save}>
      <label>
        Name
        <input
          value={label}
          maxLength={MAX_STEP_TEXT_LENGTH}
          pattern=".*\S.*"
          title="Write a name"
          required
          onChange={(event) => {
            setLabel(event.target.value);
          }}
        />
      </label>
      {editsValue && (
        <label>
          Value
          <textarea
            rows={2}
            value={value}
            maxLength={MAX_STEP_TEXT_LENGTH}
            required
            onChange={(event) => {
              setValue(event.target.value);
            }}
          />
        </label>
      )}
      <div className="actions">
        <button type="submit" disabled={busy || lacksValue}>
          Save step
        </button>
        <button type="button" className="secondary" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="secondary" disabled={busy} onClick={onDelete}>
          Delete step
        </button>
      </div>
    </form>
  );
}

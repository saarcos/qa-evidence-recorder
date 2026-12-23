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
  onCancel: () => void;
}

export function StepForm({ step, number, busy, onSave, onCancel }: StepFormProps) {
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
      <p className="hint">
        This does not change the network log. What you typed on the page can still be in the request
        it sent.
      </p>
      <div className="actions">
        <button type="button" className="secondary" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" disabled={busy || lacksValue}>
          Save step
        </button>
      </div>
    </form>
  );
}

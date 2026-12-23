import { useState } from "react";
import type { TesterAction } from "@/application/ports";
import { hasEditableLabel, type StepCorrection } from "@/core/model/step-correction";
import { actionTexts } from "@/core/report/action-text";
import { ConfirmDelete } from "../components/ConfirmDelete";
import { StepForm } from "./StepForm";

interface StepListProps {
  actions: TesterAction[];
  busy: boolean;
  onCorrect: (stepId: string, correction: StepCorrection) => Promise<boolean>;
  onDelete: (stepId: string) => void;
}

export function StepList({ actions, busy, onCorrect, onDelete }: StepListProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const texts = actionTexts(actions);
  const close = () => {
    setEditingId(null);
  };

  function row(action: TesterAction, index: number) {
    const number = index + 1;
    const name = `step ${String(number)}`;
    const text = (
      <span>
        {number}. {texts[index]}
      </span>
    );
    if (action.type === "navigation" || !hasEditableLabel(action)) {
      return (
        <>
          {text}
          <ConfirmDelete
            subject={name}
            consequence="The step will be removed from the evidence."
            busy={busy}
            onConfirm={() => {
              onDelete(action.id);
            }}
          />
        </>
      );
    }
    if (action.id === editingId) {
      return (
        <StepForm
          step={action}
          number={number}
          busy={busy}
          onSave={(correction) => {
            void onCorrect(action.id, correction).then((saved) => {
              if (saved) close();
            });
          }}
          onDelete={() => {
            onDelete(action.id);
          }}
          onCancel={close}
        />
      );
    }
    return (
      <>
        {text}
        <button
          type="button"
          className="secondary"
          aria-label={`Edit ${name}`}
          onClick={() => {
            setEditingId(action.id);
          }}
        >
          Edit
        </button>
      </>
    );
  }

  return (
    <details className="review">
      <summary>Steps ({actions.length})</summary>
      <p className="hint">
        Changing or deleting a step does not change the network log. What you typed on the page can
        still be in the request it sent.
      </p>
      <ol className="entries" aria-label="Steps">
        {actions.map((action, index) => (
          <li key={action.id}>{row(action, index)}</li>
        ))}
      </ol>
    </details>
  );
}

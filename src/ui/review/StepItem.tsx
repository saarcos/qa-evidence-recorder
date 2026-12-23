import { useState } from "react";
import type { TesterAction } from "@/application/ports";
import { hasEditableLabel, type StepCorrection } from "@/core/model/step-correction";
import { ConfirmDelete } from "../components/ConfirmDelete";
import { IconButton } from "../components/IconButton";
import { StepForm } from "./StepForm";

export interface StepActions {
  busy: boolean;
  correct: (stepId: string, correction: StepCorrection) => Promise<boolean>;
  remove: (stepId: string) => void;
}

interface StepItemProps {
  action: TesterAction;
  number: number;
  text: string;
  time: string;
  actions: StepActions;
}

export function StepItem({ action, number, text, time, actions }: StepItemProps) {
  const [editing, setEditing] = useState(false);
  const { busy, correct, remove } = actions;
  const name = `step ${String(number)}`;
  const close = () => {
    setEditing(false);
  };

  if (editing && action.type === "step") {
    return (
      <StepForm
        step={action}
        number={number}
        busy={busy}
        onSave={(correction) => {
          void correct(action.id, correction).then((saved) => {
            if (saved) close();
          });
        }}
        onCancel={close}
      />
    );
  }
  return (
    <>
      <span className="time">{time}</span>
      <span className="grow">{text}</span>
      {action.type === "step" && hasEditableLabel(action) && (
        <IconButton
          icon="edit"
          label={`Edit ${name}`}
          onClick={() => {
            setEditing(true);
          }}
        />
      )}
      <ConfirmDelete
        subject={name}
        consequence="The step will be removed from the evidence. The request it sent stays in the network log."
        busy={busy}
        onConfirm={() => {
          remove(action.id);
        }}
      />
    </>
  );
}

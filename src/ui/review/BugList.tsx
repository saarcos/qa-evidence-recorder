import { useState } from "react";
import type { Bug, BugDetails, Screenshot } from "@/core/model/bug";
import { BugForm } from "../bugs/BugForm";
import { captureNote } from "../bugs/bug-text";

export interface NumberedBug {
  bug: Bug;
  number: number;
}

interface BugListProps {
  bugs: NumberedBug[];
  busy: boolean;
  screenshot: (screenshotId: string) => Promise<Screenshot | null>;
  onSave: (bug: Bug, details: BugDetails) => Promise<boolean>;
  onDelete: (bug: Bug) => void;
}

export function BugList({ bugs, busy, screenshot, onSave, onDelete }: BugListProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const close = () => {
    setEditingId(null);
  };

  return (
    <ul className="entries" aria-label="Saved bugs">
      {bugs.map(({ bug, number }) => (
        <li key={bug.id}>
          {bug.id === editingId ? (
            <BugForm
              bug={bug}
              number={number}
              hidden={false}
              busy={busy}
              screenshot={screenshot}
              onSave={(details) => {
                void onSave(bug, details).then((saved) => {
                  if (saved) close();
                });
              }}
              onDelete={() => {
                onDelete(bug);
              }}
              onCancel={close}
            />
          ) : (
            <>
              <span>
                {number}. {bug.title}
                {bug.screenshotIds.length === 0 && <small> {captureNote(bug)}</small>}
              </span>
              <button
                type="button"
                className="secondary"
                aria-label={`Edit bug ${String(number)}`}
                onClick={() => {
                  setEditingId(bug.id);
                }}
              >
                Edit
              </button>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

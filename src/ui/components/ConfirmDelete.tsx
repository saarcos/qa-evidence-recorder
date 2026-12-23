import { useState } from "react";
import { IconButton } from "./IconButton";

interface ConfirmDeleteProps {
  subject: string;
  consequence: string;
  busy: boolean;
  onConfirm: () => void;
}

export function ConfirmDelete({ subject, consequence, busy, onConfirm }: ConfirmDeleteProps) {
  const [confirming, setConfirming] = useState(false);

  if (!confirming) {
    return (
      <IconButton
        icon="trash"
        label={`Delete ${subject}`}
        disabled={busy}
        onClick={() => {
          setConfirming(true);
        }}
      />
    );
  }

  return (
    <div role="group" aria-label={`Confirm deleting ${subject}`} className="notice confirm">
      <p>{consequence} This cannot be undone.</p>
      <div className="actions">
        <button
          type="button"
          className="secondary"
          autoFocus
          onClick={() => {
            setConfirming(false);
          }}
        >
          Keep
        </button>
        <button
          type="button"
          className="danger"
          disabled={busy}
          onClick={() => {
            setConfirming(false);
            onConfirm();
          }}
        >
          Delete
        </button>
      </div>
    </div>
  );
}

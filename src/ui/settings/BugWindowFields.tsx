import { useState, type SubmitEvent } from "react";
import { MAX_WINDOW_SECONDS, type BugWindow } from "@/core/model/settings";

interface BugWindowFieldsProps {
  saved: BugWindow;
  onChange: (bugWindow: BugWindow) => void;
}

const FIELDS = [
  { field: "beforeSeconds", label: "Seconds before" },
  { field: "afterSeconds", label: "Seconds after" },
] as const;

export function BugWindowFields({ saved, onChange }: BugWindowFieldsProps) {
  const [draft, setDraft] = useState({
    beforeSeconds: String(saved.beforeSeconds),
    afterSeconds: String(saved.afterSeconds),
  });
  const unchanged = FIELDS.every(({ field }) => draft[field] === String(saved[field]));

  function save(event: SubmitEvent): void {
    event.preventDefault();
    onChange({
      beforeSeconds: Number(draft.beforeSeconds),
      afterSeconds: Number(draft.afterSeconds),
    });
  }

  return (
    <section aria-labelledby="bug-window-title">
      <h2 id="bug-window-title">What to show around a bug</h2>
      <p className="hint">
        The report shows the steps, errors and failed requests close to each bug. This also applies
        when you export earlier sessions.
      </p>
      <form className="fields" onSubmit={save}>
        {FIELDS.map(({ field, label }) => (
          <label key={field}>
            {label}
            <input
              type="number"
              required
              min={0}
              max={MAX_WINDOW_SECONDS}
              step={1}
              value={draft[field]}
              onChange={(event) => {
                setDraft({ ...draft, [field]: event.target.value });
              }}
            />
          </label>
        ))}
        <button type="submit" disabled={unchanged}>
          Save seconds
        </button>
      </form>
    </section>
  );
}

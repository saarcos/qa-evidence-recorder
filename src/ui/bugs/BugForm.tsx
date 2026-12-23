import { useState, type SubmitEvent } from "react";
import {
  MAX_DETAIL_LENGTH,
  MAX_TITLE_LENGTH,
  SEVERITIES,
  type Bug,
  type BugDetails,
  type Screenshot,
  type Severity,
} from "@/core/model/bug";
import { ConfirmDelete } from "../components/ConfirmDelete";
import { ScreenshotPreview } from "./ScreenshotPreview";
import { captureNote, markedTime } from "./bug-text";

interface BugFormProps {
  bug: Bug;
  number: number;
  hidden: boolean;
  busy: boolean;
  screenshot: (screenshotId: string) => Promise<Screenshot | null>;
  onSave: (details: BugDetails) => void;
  onDelete: () => void;
  onCancel?: () => void;
}

const DETAILS = [
  { field: "summary", label: "Summary" },
  { field: "actual", label: "Actual result" },
  { field: "expected", label: "Expected result" },
  { field: "acceptanceCriteria", label: "Acceptance criteria" },
] as const;

const SEVERITY_LABELS: Record<Severity, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  critical: "Critical",
};

export function BugForm({
  bug,
  number,
  hidden,
  busy,
  screenshot,
  onSave,
  onDelete,
  onCancel,
}: BugFormProps) {
  const [draft, setDraft] = useState<BugDetails>(bug);
  const [screenshotId] = bug.screenshotIds;
  const note = captureNote(bug);
  const change = (changes: Partial<BugDetails>) => {
    setDraft((current) => ({ ...current, ...changes }));
  };

  function save(event: SubmitEvent): void {
    event.preventDefault();
    const written = DETAILS.flatMap(({ field }) => {
      const text = draft[field]?.trim();
      return text ? [[field, text]] : [];
    });
    onSave({
      title: draft.title.trim(),
      severity: draft.severity,
      ...(Object.fromEntries(written) as Partial<BugDetails>),
    });
  }

  return (
    <form className="fields" hidden={hidden} aria-label={`Bug ${String(number)}`} onSubmit={save}>
      <p>
        <strong>Bug {number}</strong>, marked at {markedTime(bug)}
      </p>
      {screenshotId !== undefined && (
        <ScreenshotPreview
          screenshotId={screenshotId}
          load={screenshot}
          description="Page when the bug was marked"
        />
      )}
      {note !== null && <p className="hint">{note}</p>}
      {bug.dialogMessage !== undefined && (
        <p>The page was showing this message: “{bug.dialogMessage}”</p>
      )}
      <label>
        Title
        <input
          value={draft.title}
          maxLength={MAX_TITLE_LENGTH}
          pattern=".*\S.*"
          title="Write a title"
          required
          onChange={(event) => {
            change({ title: event.target.value });
          }}
        />
      </label>
      <label>
        Severity
        <select
          value={draft.severity}
          onChange={(event) => {
            const severity = SEVERITIES.find((known) => known === event.target.value);
            if (severity) change({ severity });
          }}
        >
          {SEVERITIES.map((severity) => (
            <option key={severity} value={severity}>
              {SEVERITY_LABELS[severity]}
            </option>
          ))}
        </select>
      </label>
      <details>
        <summary>More details (optional)</summary>
        <div className="fields">
          {DETAILS.map(({ field, label }) => (
            <label key={field}>
              {label}
              <textarea
                rows={3}
                value={draft[field] ?? ""}
                maxLength={MAX_DETAIL_LENGTH}
                onChange={(event) => {
                  change({ [field]: event.target.value });
                }}
              />
            </label>
          ))}
        </div>
      </details>
      <div className="actions">
        <button type="submit" disabled={busy}>
          Save bug
        </button>
        {onCancel && (
          <button type="button" className="secondary" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
      <ConfirmDelete
        subject={`bug ${String(number)}`}
        consequence="The bug and its screenshot will be deleted."
        busy={busy}
        onConfirm={onDelete}
      />
    </form>
  );
}

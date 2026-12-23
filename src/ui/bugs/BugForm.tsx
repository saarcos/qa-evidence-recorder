import { useState, type SubmitEvent } from "react";
import { MAX_DETAIL_LENGTH, MAX_TITLE_LENGTH, SEVERITIES, type BugDetails } from "@/core/model/bug";
import { ConfirmDelete } from "../components/ConfirmDelete";
import type { BugActions, NumberedBug } from "./bug-actions";
import { captureNote, markedTime, pagePath, SEVERITY_LABELS } from "./bug-text";
import { BugScripts } from "./BugScripts";
import { ScreenshotPreview } from "./ScreenshotPreview";

interface BugFormProps extends NumberedBug {
  actions: BugActions;
  leaveLabel: string;
  onSaved: () => void;
  onLeave: () => void;
}

const DETAILS = [
  { field: "summary", label: "Summary", example: "What is wrong, in one or two lines" },
  { field: "actual", label: "Actual result", example: "What happened" },
  { field: "expected", label: "Expected result", example: "What should have happened" },
  {
    field: "acceptanceCriteria",
    label: "Acceptance criteria",
    example: "How to know it is fixed",
  },
] as const;

export function BugForm({ bug, number, actions, leaveLabel, onSaved, onLeave }: BugFormProps) {
  const [enlarged, setEnlarged] = useState(false);
  const { busy, drafts, screenshot } = actions;
  const draft = drafts.of(bug);
  const [screenshotId] = bug.screenshotIds;
  const note = captureNote(bug);
  const change = (changes: Partial<BugDetails>) => {
    drafts.change(bug, changes);
  };

  function save(event: SubmitEvent): void {
    event.preventDefault();
    const written = DETAILS.flatMap(({ field }) => {
      const text = draft[field]?.trim();
      return text ? [[field, text]] : [];
    });
    const details = {
      title: draft.title.trim(),
      severity: draft.severity,
      ...(Object.fromEntries(written) as Partial<BugDetails>),
    };
    void actions.save(bug, details).then((saved) => {
      if (!saved) return;
      drafts.discard(bug);
      onSaved();
    });
  }

  return (
    <form className="fields" aria-label={`Bug ${String(number)}`} onSubmit={save}>
      <div className={enlarged ? "bug-heading enlarged" : "bug-heading"}>
        {screenshotId !== undefined && (
          <ScreenshotPreview
            key={screenshotId}
            screenshotId={screenshotId}
            load={screenshot}
            description="Page when the bug was marked"
          />
        )}
        <div className="grow">
          <h2>
            <span className="bug-number">{number}</span>
            Bug {number}
          </h2>
          <p>Marked at {markedTime(bug)}</p>
          <p className="path">{pagePath(bug.url)}</p>
          {screenshotId !== undefined && (
            <button
              type="button"
              className="text-button"
              aria-pressed={enlarged}
              onClick={() => {
                setEnlarged(!enlarged);
              }}
            >
              Enlarge screenshot
            </button>
          )}
        </div>
        <ConfirmDelete
          subject={`bug ${String(number)}`}
          consequence="The bug and its screenshot will be deleted."
          busy={busy}
          onConfirm={() => {
            actions.remove(bug);
          }}
        />
      </div>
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
      <fieldset className="severity">
        <legend>Severity</legend>
        <div className="segments">
          {SEVERITIES.map((severity) => (
            <label key={severity}>
              <input
                type="radio"
                name={`severity-${bug.id}`}
                checked={draft.severity === severity}
                onChange={() => {
                  change({ severity });
                }}
              />
              {SEVERITY_LABELS[severity]}
            </label>
          ))}
        </div>
      </fieldset>
      {DETAILS.map(({ field, label, example }) => (
        <label key={field}>
          {label}
          <textarea
            rows={2}
            value={draft[field] ?? ""}
            placeholder={example}
            maxLength={MAX_DETAIL_LENGTH}
            onChange={(event) => {
              change({ [field]: event.target.value });
            }}
          />
        </label>
      ))}
      <BugScripts bug={bug} actions={actions} />
      <div className="actions">
        <button type="button" className="secondary" onClick={onLeave}>
          {leaveLabel}
        </button>
        <button type="submit" disabled={busy}>
          Save bug
        </button>
      </div>
    </form>
  );
}

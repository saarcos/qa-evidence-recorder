import { SEVERITY_LABELS, captureNote, markedTime } from "./bug-text";
import type { BugActions, NumberedBug } from "./bug-actions";
import { ConfirmDelete } from "../components/ConfirmDelete";
import { IconButton } from "../components/IconButton";
import { ScreenshotPreview } from "./ScreenshotPreview";

interface BugCardProps extends NumberedBug {
  actions: BugActions;
  onEdit: () => void;
}

export function BugCard({ bug, number, actions, onEdit }: BugCardProps) {
  const isDraft = bug.status === "draft";
  const [screenshotId] = bug.screenshotIds;
  const note = captureNote(bug);
  const name = `bug ${String(number)}`;

  return (
    <>
      <span className={isDraft ? "bug-number draft" : "bug-number"}>{number}</span>
      <div className="grow">
        <strong className={isDraft ? "untitled" : undefined}>
          {isDraft ? "Needs a title" : bug.title}
        </strong>
        <small>
          {SEVERITY_LABELS[bug.severity]} · {markedTime(bug)}
          {note !== null && ` · ${note}`}
        </small>
        {!isDraft && actions.openPrompt && (
          <button
            type="button"
            className="text-button"
            aria-label={`AI prompt for ${name}`}
            onClick={() => {
              actions.openPrompt?.(bug);
            }}
          >
            AI prompt
          </button>
        )}
      </div>
      {screenshotId !== undefined && (
        <ScreenshotPreview
          key={screenshotId}
          screenshotId={screenshotId}
          load={actions.screenshot}
          description={`Page when ${name} was marked`}
        />
      )}
      <IconButton
        icon="edit"
        label={isDraft ? `Add a title to ${name}` : `Edit ${name}`}
        onClick={onEdit}
      />
      <ConfirmDelete
        subject={name}
        consequence="The bug and its screenshot will be deleted."
        busy={actions.busy}
        onConfirm={() => {
          actions.remove(bug);
        }}
      />
    </>
  );
}

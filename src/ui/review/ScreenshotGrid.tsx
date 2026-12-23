import type { Bug, Screenshot } from "@/core/model/bug";
import { ScreenshotPreview } from "../bugs/ScreenshotPreview";
import { clockTime } from "../clock-time";
import { ConfirmDelete } from "../components/ConfirmDelete";

interface ScreenshotGridProps {
  screenshots: Screenshot[];
  bugs: Bug[];
  busy: boolean;
  load: (screenshotId: string) => Promise<Screenshot | null>;
  onDelete: (screenshotId: string) => void;
}

export function ScreenshotGrid({ screenshots, bugs, busy, load, onDelete }: ScreenshotGridProps) {
  return (
    <details className="review">
      <summary>Screenshots ({screenshots.length})</summary>
      <ul className="screenshots" aria-label="Screenshots">
        {screenshots.map(({ id, takenAt }, index) => {
          const bugIndex = bugs.findIndex(({ screenshotIds }) => screenshotIds.includes(id));
          const time = clockTime(takenAt);
          return (
            <li key={id}>
              <ScreenshotPreview screenshotId={id} load={load} description={`Page at ${time}`} />
              <p>
                {time}
                {bugIndex !== -1 && `, bug ${String(bugIndex + 1)}`}
              </p>
              <ConfirmDelete
                subject={`screenshot ${String(index + 1)}`}
                consequence={
                  bugIndex === -1
                    ? "The screenshot will be deleted."
                    : `Bug ${String(bugIndex + 1)} will be left without its screenshot.`
                }
                busy={busy}
                onConfirm={() => {
                  onDelete(id);
                }}
              />
            </li>
          );
        })}
      </ul>
    </details>
  );
}

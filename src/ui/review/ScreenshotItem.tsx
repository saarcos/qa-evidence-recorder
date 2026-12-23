import type { Screenshot } from "@/core/model/bug";
import { ConfirmDelete } from "../components/ConfirmDelete";
import { ScreenshotPreview } from "../bugs/ScreenshotPreview";

export interface NumberedScreenshot {
  screenshot: Screenshot;
  number: number;
  bugNumber: number | null;
}

export interface ScreenshotActions {
  busy: boolean;
  load: (screenshotId: string) => Promise<Screenshot | null>;
  remove: (screenshotId: string) => void;
}

interface ScreenshotItemProps extends NumberedScreenshot {
  time: string;
  actions: ScreenshotActions;
}

export function ScreenshotItem({
  screenshot: { id },
  number,
  bugNumber,
  time,
  actions: { busy, load, remove },
}: ScreenshotItemProps) {
  return (
    <>
      <span className="time">{time}</span>
      <span className="grow">Screenshot{bugNumber !== null && ` of bug ${String(bugNumber)}`}</span>
      <ScreenshotPreview screenshotId={id} load={load} description={`Page at ${time}`} />
      <ConfirmDelete
        subject={`screenshot ${String(number)}`}
        consequence={
          bugNumber === null
            ? "The screenshot will be deleted."
            : `Bug ${String(bugNumber)} will be left without its screenshot.`
        }
        busy={busy}
        onConfirm={() => {
          remove(id);
        }}
      />
    </>
  );
}

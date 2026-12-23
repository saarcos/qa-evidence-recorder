import type { Bug } from "@/core/model/bug";
import { clockTime } from "../clock-time";

export const markedTime = ({ markedAt }: Pick<Bug, "markedAt">) => clockTime(markedAt);

export function captureNote({ capture, dialogMessage, screenshotIds }: Bug): string | null {
  switch (capture) {
    case "taken":
      if (screenshotIds.length === 0) return "Its screenshot was deleted.";
      return dialogMessage === undefined
        ? null
        : "The screenshot was taken after the message was closed.";
    case "failed":
      return "The bug is saved, but the screenshot could not be taken.";
    case "pending":
      return dialogMessage === undefined
        ? "Taking the screenshot…"
        : "The screenshot will be taken when you close the message on the page.";
  }
}

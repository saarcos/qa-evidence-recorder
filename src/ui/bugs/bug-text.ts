import type { Bug } from "@/core/model/bug";

export const markedTime = ({ markedAt }: Pick<Bug, "markedAt">) =>
  new Date(markedAt).toLocaleTimeString("en", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });

export function captureNote({ capture, dialogMessage }: Bug): string | null {
  switch (capture) {
    case "taken":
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

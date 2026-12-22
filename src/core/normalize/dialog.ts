import type Protocol from "devtools-protocol";
import type { EventDraft } from "../model/draft";

export function dialogDraft(
  { type, message, url }: Protocol.Page.JavascriptDialogOpeningEvent,
  at: number,
): Extract<EventDraft, { type: "dialog" }> {
  return { type: "dialog", at, kind: type, message, url };
}

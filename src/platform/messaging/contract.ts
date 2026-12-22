import type { SessionCommand } from "@/core/model/session-command";
import { MAX_BUILD_LENGTH } from "@/core/normalize/build";

export type PanelRequest = SessionCommand | { type: "sync" };

export type Message = PanelRequest | { type: "session-changed" };

const isTabId = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0;

export function parseMessage(value: unknown): Message | null {
  if (typeof value !== "object" || value === null || !("type" in value)) return null;
  switch (value.type) {
    case "sync":
    case "stop":
    case "session-changed":
      return { type: value.type };
    case "start":
    case "reconnect":
      return "tabId" in value && isTabId(value.tabId)
        ? { type: value.type, tabId: value.tabId }
        : null;
    case "set-build":
      return "sessionId" in value &&
        typeof value.sessionId === "string" &&
        "value" in value &&
        typeof value.value === "string" &&
        value.value.length <= MAX_BUILD_LENGTH
        ? { type: value.type, sessionId: value.sessionId, value: value.value }
        : null;
    default:
      return null;
  }
}

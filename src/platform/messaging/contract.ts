import { MAX_DETAIL_LENGTH, MAX_TITLE_LENGTH, SEVERITIES, type BugDetails } from "@/core/model/bug";
import type { SessionCommand } from "@/core/model/session-command";
import { MAX_STEP_TEXT_LENGTH, type StepCorrection } from "@/core/model/step-correction";
import { MAX_BUILD_LENGTH } from "@/core/normalize/build";

export type PanelRequest = SessionCommand | { type: "sync" };

export type Message = PanelRequest | { type: "session-changed" };

const isTabId = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0;

const DETAIL_FIELDS = ["summary", "actual", "expected", "acceptanceCriteria"] as const;

function parseBugDetails(value: unknown): BugDetails | null {
  if (typeof value !== "object" || value === null) return null;
  const { title, severity: received, ...rest } = value as Record<string, unknown>;
  const severity = SEVERITIES.find((known) => known === received);
  if (typeof title !== "string" || title.trim() === "" || title.length > MAX_TITLE_LENGTH) {
    return null;
  }
  if (!severity) return null;
  const details: BugDetails = { title: title.trim(), severity };
  for (const field of DETAIL_FIELDS) {
    const text = rest[field];
    if (text === undefined) continue;
    if (typeof text !== "string" || text.length > MAX_DETAIL_LENGTH) return null;
    details[field] = text;
  }
  return details;
}

const isStepText = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "" && value.length <= MAX_STEP_TEXT_LENGTH;

function parseStepCorrection(received: unknown): StepCorrection | null {
  if (typeof received !== "object" || received === null || !("label" in received)) return null;
  const { label } = received;
  const value = "value" in received ? received.value : undefined;
  if (!isStepText(label)) return null;
  if (value === undefined) return { label: label.trim() };
  return isStepText(value) ? { label: label.trim(), value: value.trim() } : null;
}

export function parseMessage(value: unknown): Message | null {
  if (typeof value !== "object" || value === null || !("type" in value)) return null;
  switch (value.type) {
    case "sync":
    case "stop":
    case "mark-bug":
    case "take-screenshot":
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
    case "save-bug": {
      if (!("sessionId" in value && "bugId" in value && "details" in value)) return null;
      const { sessionId, bugId } = value;
      const details = parseBugDetails(value.details);
      return typeof sessionId === "string" && typeof bugId === "string" && details
        ? { type: value.type, sessionId, bugId, details }
        : null;
    }
    case "delete-bug":
      return "sessionId" in value &&
        typeof value.sessionId === "string" &&
        "bugId" in value &&
        typeof value.bugId === "string"
        ? { type: value.type, sessionId: value.sessionId, bugId: value.bugId }
        : null;
    case "correct-step": {
      if (!("sessionId" in value && "stepId" in value && "correction" in value)) return null;
      const { sessionId, stepId } = value;
      const correction = parseStepCorrection(value.correction);
      return typeof sessionId === "string" && typeof stepId === "string" && correction
        ? { type: value.type, sessionId, stepId, correction }
        : null;
    }
    case "delete-step":
      return "sessionId" in value &&
        typeof value.sessionId === "string" &&
        "stepId" in value &&
        typeof value.stepId === "string"
        ? { type: value.type, sessionId: value.sessionId, stepId: value.stepId }
        : null;
    case "delete-screenshot":
      return "sessionId" in value &&
        typeof value.sessionId === "string" &&
        "screenshotId" in value &&
        typeof value.screenshotId === "string"
        ? { type: value.type, sessionId: value.sessionId, screenshotId: value.screenshotId }
        : null;
    case "delete-session":
      return "sessionId" in value && typeof value.sessionId === "string"
        ? { type: value.type, sessionId: value.sessionId }
        : null;
    default:
      return null;
  }
}

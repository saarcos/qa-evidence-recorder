import type { BugDetails } from "./bug";
import type { ManualScript, ScriptSource } from "./script";
import type { InvalidTransition } from "./session";
import type { StepCorrection } from "./step-correction";

export type SessionCommand =
  | { type: "start"; tabId: number }
  | { type: "reconnect"; tabId: number }
  | { type: "stop" }
  | { type: "set-build"; sessionId: string; value: string }
  | { type: "mark-bug" }
  | { type: "take-screenshot" }
  | { type: "save-bug"; sessionId: string; bugId: string; details: BugDetails }
  | { type: "delete-bug"; sessionId: string; bugId: string }
  | { type: "correct-step"; sessionId: string; stepId: string; correction: StepCorrection }
  | { type: "delete-step"; sessionId: string; stepId: string }
  | { type: "run-script"; source: ScriptSource }
  | { type: "add-script"; sessionId: string; script: ManualScript }
  | { type: "link-script"; sessionId: string; bugId: string; scriptId: string; linked: boolean }
  | { type: "delete-script"; sessionId: string; scriptId: string }
  | { type: "delete-screenshot"; sessionId: string; screenshotId: string }
  | { type: "delete-session"; sessionId: string };

export type SessionError =
  | InvalidTransition
  | { type: "session-active"; sessionId: string }
  | { type: "session-missing" }
  | { type: "session-in-progress" }
  | { type: "bug-missing" }
  | { type: "step-missing" }
  | { type: "script-missing" }
  | { type: "script-outside-session" }
  | { type: "script-failed"; message: string }
  | { type: "screenshot-missing" }
  | { type: "not-recording" }
  | { type: "screenshot-failed" }
  | { type: "page-restricted" }
  | { type: "connection-failed"; message: string };

export type CommandError =
  | SessionError
  | { type: "invalid-message" }
  | { type: "unexpected"; message: string };

export type CommandResult = { ok: true } | { ok: false; error: CommandError };

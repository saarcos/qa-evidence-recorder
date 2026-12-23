import type { BugDetails } from "./bug";
import type { InvalidTransition } from "./session";

export type SessionCommand =
  | { type: "start"; tabId: number }
  | { type: "reconnect"; tabId: number }
  | { type: "stop" }
  | { type: "set-build"; sessionId: string; value: string }
  | { type: "mark-bug" }
  | { type: "take-screenshot" }
  | { type: "save-bug"; sessionId: string; bugId: string; details: BugDetails };

export type SessionError =
  | InvalidTransition
  | { type: "session-active"; sessionId: string }
  | { type: "session-missing" }
  | { type: "bug-missing" }
  | { type: "not-recording" }
  | { type: "screenshot-failed" }
  | { type: "page-restricted" }
  | { type: "connection-failed"; message: string };

export type CommandError =
  | SessionError
  | { type: "invalid-message" }
  | { type: "unexpected"; message: string };

export type CommandResult = { ok: true } | { ok: false; error: CommandError };

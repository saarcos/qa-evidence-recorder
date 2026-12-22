import type { InvalidTransition } from "./session";

export type SessionCommand =
  | { type: "start"; tabId: number }
  | { type: "reconnect"; tabId: number }
  | { type: "stop" };

export type SessionError =
  | InvalidTransition
  | { type: "session-active"; sessionId: string }
  | { type: "page-restricted" }
  | { type: "connection-failed"; message: string };

export type CommandError =
  | SessionError
  | { type: "invalid-message" }
  | { type: "unexpected"; message: string };

export type CommandResult = { ok: true } | { ok: false; error: CommandError };

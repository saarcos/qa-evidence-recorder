import type { Environment } from "./environment";

export type SessionStatus = "starting" | "recording" | "interrupted" | "stopped";

export type SessionState = "idle" | SessionStatus;

export type SessionSignal =
  | "start"
  | "connected"
  | "connection-failed"
  | "disconnected"
  | "reconnected"
  | "stop";

export type UncapturedChannel = "websocket" | "eventsource" | "cross-origin-iframe";

export interface Build {
  value: string | null;
  source: "rule" | "meta" | "manual" | "none";
}

export interface Session {
  id: string;
  schemaVersion: number;
  status: SessionStatus;
  tabId: number | null;
  site?: string;
  startedAt: number;
  endedAt?: number;
  environment: Environment | null;
  uncapturedChannels: UncapturedChannel[];
  build: Build;
}

export interface InvalidTransition {
  type: "invalid-transition";
  from: SessionState;
  signal: SessionSignal;
}

export type TransitionResult =
  | { ok: true; state: SessionState }
  | { ok: false; error: InvalidTransition };

const TRANSITIONS: Record<SessionState, Partial<Record<SessionSignal, SessionState>>> = {
  idle: { start: "starting" },
  starting: { connected: "recording", "connection-failed": "idle" },
  recording: { disconnected: "interrupted", stop: "stopped" },
  interrupted: { reconnected: "recording", stop: "stopped" },
  stopped: {},
};

export function transition(from: SessionState, signal: SessionSignal): TransitionResult {
  const state = TRANSITIONS[from][signal];
  return state
    ? { ok: true, state }
    : { ok: false, error: { type: "invalid-transition", from, signal } };
}

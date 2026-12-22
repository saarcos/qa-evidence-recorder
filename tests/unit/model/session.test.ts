import { describe, expect, it } from "vitest";
import {
  transition,
  type SessionSignal,
  type SessionState,
} from "../../../src/core/model/session";

const STATES: SessionState[] = ["idle", "starting", "recording", "interrupted", "stopped"];
const SIGNALS: SessionSignal[] = [
  "start",
  "connected",
  "connection-failed",
  "disconnected",
  "reconnected",
  "stop",
];
const VALID: [SessionState, SessionSignal, SessionState][] = [
  ["idle", "start", "starting"],
  ["starting", "connected", "recording"],
  ["starting", "connection-failed", "idle"],
  ["recording", "disconnected", "interrupted"],
  ["recording", "stop", "stopped"],
  ["interrupted", "reconnected", "recording"],
  ["interrupted", "stop", "stopped"],
];

const INVALID = STATES.flatMap((from) => SIGNALS.map((signal) => [from, signal] as const)).filter(
  ([from, signal]) => !VALID.some(([state, valid]) => state === from && valid === signal),
);

describe("session transitions", () => {
  it.each(VALID)("%s + %s -> %s", (from, signal, state) => {
    expect(transition(from, signal)).toEqual({ ok: true, state });
  });

  it.each(INVALID)("rejects %s + %s", (from, signal) => {
    expect(transition(from, signal)).toEqual({
      ok: false,
      error: { type: "invalid-transition", from, signal },
    });
  });
});

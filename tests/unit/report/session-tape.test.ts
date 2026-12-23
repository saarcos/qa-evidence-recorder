import { describe, expect, it } from "vitest";
import type { SessionEvent } from "@/core/model/events";
import {
  addMarks,
  NO_MARKS,
  recordedUntil,
  spreadPositions,
  tapePosition,
  tapeSlots,
} from "@/core/report/session-tape";
import { consoleEvent, navigationEvent, session, stepEvent } from "../storage/samples";

const at = (event: SessionEvent, time: number): SessionEvent => ({ ...event, at: time });

const gap = (from: number, changes: Partial<SessionEvent> = {}) =>
  ({
    id: `gap-${String(from)}`,
    sessionId: "a",
    seq: from,
    at: from,
    type: "gap",
    reason: "tab-closed",
    ...changes,
  }) as SessionEvent;

describe("tape marks", () => {
  it("keeps the time of steps, errors and gaps", () => {
    const first = addMarks(NO_MARKS, [
      at(navigationEvent("a", 1).value, 10),
      at(consoleEvent("a", 2).value, 20),
    ]);
    const marks = addMarks(first, [
      at(stepEvent("a", 3).value, 30),
      at(consoleEvent("a", 4, "error").value, 40),
      gap(50, { resumedAt: 60 }),
      gap(70),
      gap(80, { reason: "write-failed" }),
    ]);
    expect(marks).toEqual({
      steps: [10, 30],
      errors: [40],
      gaps: [
        { from: 50, to: 60 },
        { from: 70, to: null },
      ],
    });
    expect(NO_MARKS.steps).toEqual([]);
  });
});

describe("recorded time", () => {
  const marks = { ...NO_MARKS, gaps: [{ from: 40, to: null }] };

  it("follows the clock while recording", () => {
    expect(recordedUntil(session("a").value, marks, 90)).toBe(90);
  });

  it("stops where the connection was lost", () => {
    const interrupted = session("a", { status: "interrupted" }).value;
    expect(recordedUntil(interrupted, marks, 90)).toBe(40);
    expect(recordedUntil(interrupted, NO_MARKS, 90)).toBe(90);
  });

  it("ends when the session was stopped", () => {
    const stopped = session("a", { status: "stopped", endedAt: 70 }).value;
    expect(recordedUntil(stopped, marks, 90)).toBe(70);
  });
});

describe("tape layout", () => {
  const span = { start: 100, end: 200 };

  it("places a time inside the session", () => {
    expect([100, 150, 200, 50, 900].map((time) => tapePosition(time, span))).toEqual([
      0, 0.5, 1, 0, 1,
    ]);
    expect(tapePosition(100, { start: 100, end: 100 })).toBe(0);
  });

  it("shows the error when a step shares its place", () => {
    const marks = { ...NO_MARKS, steps: [100, 130, 200], errors: [135] };
    expect(tapeSlots(marks, span, 4)).toEqual(["step", "error", null, "step"]);
  });

  it("separates bugs marked almost at the same time", () => {
    const rounded = (positions: number[]) =>
      spreadPositions(positions, 0.1).map((position) => Number(position.toFixed(2)));
    expect(rounded([0.2, 0.21, 0.6])).toEqual([0.2, 0.3, 0.6]);
    expect(rounded([0.97, 0.98, 0.99])).toEqual([0.8, 0.9, 1]);
    expect(rounded([])).toEqual([]);
    const crowded = rounded(Array.from({ length: 21 }, () => 1));
    expect(crowded[0]).toBe(0);
    expect(crowded.at(-1)).toBe(1);
  });
});

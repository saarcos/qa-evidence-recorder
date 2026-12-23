import { describe, expect, it } from "vitest";
import type { Bug } from "@/core/model/bug";
import type { SessionEvent } from "@/core/model/events";
import type { NetworkEntry } from "@/core/model/network";
import { aroundBug, timeline, timelineLines } from "@/core/report/timeline";
import { bug, gap, message, navigation, request, session, START, step } from "./samples";

const rowsOf = (events: SessionEvent[], entries: NetworkEntry[] = [], bugs: Bug[] = []) =>
  timeline({ session: session(), events, entries, bugs });

const linesOf = (...evidence: Parameters<typeof rowsOf>) =>
  timelineLines(rowsOf(...evidence), START);

describe("the timeline", () => {
  it("joins every kind of evidence, ordered by time and then by sequence", () => {
    const lines = linesOf(
      [
        message(39.6, 5, "TypeError: undefined"),
        step(38, 3, "Second"),
        step(38, 2, "First"),
        navigation(1, 1, "https://shop.test/checkout"),
      ],
      [request(39, 4, 500)],
      [bug(41, "Payment fails")],
    );
    expect(lines).toEqual([
      "00:01  STEP     Navigate to /checkout",
      '00:38  STEP     Click button "First"',
      '00:38  STEP     Click button "Second"',
      "00:39  NETWORK  POST /api/orders -> 500 (412 ms)",
      "00:39  CONSOLE  TypeError: undefined",
      "00:41  BUG 01   Payment fails",
    ]);
  });

  it("places a failed request when it failed, not when it was sent", () => {
    const slow = request(10, 1, 504, { durationMs: 5_000 });
    expect(linesOf([step(12, 2)], [slow])).toEqual([
      '00:12  STEP     Click button "Pay now"',
      "00:15  NETWORK  POST /api/orders -> 504 (5000 ms)",
    ]);
  });

  it("leaves out successful requests and messages that are not errors", () => {
    const log = message(2, 2, "ready", { level: "warning" });
    expect(linesOf([log], [request(1, 1, 200)])).toEqual([]);
  });

  it("shows the full address of another site and why a request never got an answer", () => {
    const unanswered = request(1, 1, 0, {
      state: "failed",
      error: "net::ERR_FAILED",
      request: { method: "GET", url: "https://cdn.test/a.js", headers: [] },
    });
    expect(linesOf([], [unanswered])).toEqual([
      "00:01  NETWORK  GET https://cdn.test/a.js -> net::ERR_FAILED (412 ms)",
    ]);
  });

  it("does not repeat a failed request that Chrome also wrote to the console", () => {
    const failure = "Failed to load resource: the server responded with a status of 500 ()";
    const repeated = message(2, 2, `${failure} https://shop.test/api/orders`);
    const unknown = message(3, 3, `${failure} https://shop.test/other`);
    expect(linesOf([repeated, unknown], [request(1, 1, 500)])).toEqual([
      "00:01  NETWORK  POST /api/orders -> 500 (412 ms)",
      `00:03  CONSOLE  ${unknown.text}`,
    ]);
  });

  it("joins an error only while nothing else happens in between", () => {
    const failure = (at: number, seq: number) => message(at, seq, "Boom");
    expect(linesOf([failure(1, 1), failure(2, 2), step(3, 3), failure(4, 4)])).toEqual([
      "00:01  CONSOLE  Boom (x2, last at 00:02)",
      '00:03  STEP     Click button "Pay now"',
      "00:04  CONSOLE  Boom",
    ]);
  });

  it("shows where the recording was cut", () => {
    expect(
      linesOf([
        gap(5, 1, "tab-closed", 20),
        gap(30, 2, "write-failed"),
        gap(40, 3, "debugger-detached"),
      ]),
    ).toEqual([
      "00:05  GAP      Recording interrupted: the tab was closed. Resumed at 00:20",
      "00:30  GAP      Some evidence could not be saved",
      "00:40  GAP      Recording interrupted: Chrome disconnected the recorder. It did not resume",
    ]);
  });

  it("shows the messages of the page and the answer of the tester", () => {
    const dialog = { ...step(1, 1), type: "dialog", message: "Remove all items?" } as const;
    expect(
      linesOf([
        { ...dialog, kind: "alert", accepted: true },
        { ...dialog, kind: "confirm", accepted: false, seq: 2 },
      ]),
    ).toEqual([
      '00:01  DIALOG   alert "Remove all items?"',
      '00:01  DIALOG   confirm "Remove all items?" -> dismissed',
    ]);
  });

  it("keeps each piece of evidence in one line of limited length", () => {
    const [line = ""] = linesOf([message(1, 1, `first\nsecond ${"x".repeat(1_000)}`)]);
    expect(line).toContain("first second");
    expect(line).not.toContain("\n");
    expect(line.length).toBeLessThan(330);
  });
});

describe("what happened around a bug", () => {
  const { markedAt } = bug(60, "Payment fails");
  const seen = (events: SessionEvent[], beforeSeconds = 30, afterSeconds = 5) =>
    aroundBug(rowsOf(events), markedAt, { beforeSeconds, afterSeconds }).map(({ seq }) => seq);

  it("includes both ends of the window and nothing outside it", () => {
    const events = [step(29.9, 1), step(30, 2), step(65, 3), step(65.1, 4)];
    expect(seen(events)).toEqual([2, 3]);
    expect(seen(events, 60, 0)).toEqual([1, 2]);
  });

  it("includes an interruption that had not ended", () => {
    expect(seen([gap(2, 1, "tab-closed", 10), gap(12, 2, "tab-closed", 40)])).toEqual([2]);
    expect(seen([gap(12, 1, "tab-closed")])).toEqual([1]);
  });
});

import { describe, expect, it } from "vitest";
import type { Bug } from "@/core/model/bug";
import type { SessionEvent } from "@/core/model/events";
import { DEFAULT_BUG_WINDOW } from "@/core/model/settings";
import { consoleGroups } from "@/core/report/console-groups";
import { bugConsole, sessionReport, type ReportContent } from "@/core/report/report";
import { summarize } from "@/core/report/summary";
import { bug, gap, message, request, session, START, step } from "./samples";

const report = (content: Partial<ReportContent> = {}) =>
  sessionReport({
    session: session(),
    events: [],
    entries: [],
    bugs: [],
    images: [],
    consoleFiles: new Map(),
    scriptFiles: new Map(),
    networkFile: "network.har",
    bugWindow: DEFAULT_BUG_WINDOW,
    ...content,
  });

const section = (text: string, title: string) =>
  text.split(`\n${title}`)[1]?.split(/\n#{1,3} /)[0] ?? "";

describe("grouped console messages", () => {
  it("counts repeats with the time of the first and the last", () => {
    const groups = consoleGroups([
      message(9, 3, "Boom"),
      message(2, 1, "Boom", { stack: "at a" }),
      message(5, 2, "Boom", { level: "warning" }),
    ]);
    expect(groups).toEqual([
      {
        level: "error",
        text: "Boom",
        stack: "at a",
        count: 2,
        firstAt: START + 2_000,
        lastAt: START + 9_000,
      },
      { level: "warning", text: "Boom", count: 1, firstAt: START + 5_000, lastAt: START + 5_000 },
    ]);
  });
});

describe("the summary", () => {
  it("counts bugs by severity, errors, failed requests and gaps", () => {
    const bugs = [bug(1, "a", { severity: "low" }), bug(2, "b"), bug(3, "c")];
    const events = [message(1, 1, "Boom"), message(2, 2, "Boom"), gap(3, 3, "write-failed")];
    const entries = [request(1, 4, 200), request(1, 5, 404)];
    expect(summarize(session(), events, entries, bugs)).toMatchObject({
      durationMs: 90_000,
      bugsBySeverity: [
        { severity: "high", count: 2 },
        { severity: "low", count: 1 },
      ],
      consoleErrors: 2,
      consoleErrorGroups: [{ count: 2 }],
      failedRequests: 1,
      gaps: 1,
    });
  });
});

describe("the console file of a bug", () => {
  it("has the messages of every level around the bug, with their stack", () => {
    const events = [
      message(5, 1, "Too early"),
      message(40, 2, "Ready", { level: "log" }),
      message(41, 3, "Boom", { stack: "    at pay (shop.js:1:1)" }),
      message(42, 4, "Boom"),
    ];
    const marked = bug(45, "Payment fails");
    expect(bugConsole(session(), events, marked, DEFAULT_BUG_WINDOW)).toBe(
      "00:40  LOG      Ready\n00:41  ERROR    Boom (x2, last at 00:42)\n    at pay (shop.js:1:1)\n",
    );
    expect(bugConsole(session(), [], marked, DEFAULT_BUG_WINDOW)).toBeNull();
  });
});

describe("the report", () => {
  it("describes each bug with its own part of the timeline", () => {
    const marked = bug(60, "Payment fails", {
      actual: "Nothing happens",
      screenshotIds: ["image"],
    });
    const file = "bugs/01-payment-fails/screenshot.png";
    const text = report({
      events: [step(5, 1, "Add to cart"), step(58, 2)],
      bugs: [marked],
      images: [{ id: "image", takenAt: marked.markedAt, file }],
      consoleFiles: new Map([[marked.id, "bugs/01-payment-fails/console.txt"]]),
    });
    const details = section(text, "### Bug 01: Payment fails");
    expect(details).toContain("Severity: high");
    expect(details).toContain("**Actual result**\n\nNothing happens");
    expect(details).not.toContain("Expected result");
    expect(details).toContain(`](${file})`);
    expect(details).toContain("[console.txt](bugs/01-payment-fails/console.txt)");
    expect(details).toContain('Click button "Pay now"');
    expect(details).not.toContain("Add to cart");
    expect(section(text, "## Timeline")).toContain("Add to cart");
  });

  it("warns about what was not recorded", () => {
    expect(report()).not.toContain("Not everything was recorded");
    const text = report({
      session: session({ uncapturedChannels: ["websocket", "eventsource"] }),
      events: [gap(5, 1, "tab-closed", 9)],
    });
    expect(text).toContain("The page used WebSocket.");
    expect(text).toContain("The page used Server-Sent Events.");
    expect(text).toContain("(1 gap)");
  });

  it("says what is missing instead of guessing", () => {
    const text = report({ bugs: [bug(1, "Broken")] });
    expect(text).toContain("Version: Not detected");
    expect(text).toContain("Browser and system: Not detected");
    expect(text).toContain("Screenshot: not available");
    expect(report()).toContain("No bugs were marked.");
  });

  it("links the screenshots that belong to no bug", () => {
    const file = "screenshots/01-140010.png";
    const text = report({ images: [{ id: "loose", takenAt: START + 10_000, file }] });
    expect(section(text, "## Other screenshots")).toContain(`[00:10](${file})`);
  });

  it("does not let the page or the tester change its structure", () => {
    const attack = "\n```\n# Injected\n![x](https://evil.test/x.png)\n<script>";
    const events: SessionEvent[] = [step(1, 1, attack), message(2, 2, attack)];
    const bugs: Bug[] = [bug(3, attack, { actual: attack, dialogMessage: attack })];
    const text = report({
      session: session({ build: { value: attack, source: "meta" } }),
      events,
      bugs,
    });
    const headings = text.split("\n").filter((line) => /^#{1,3} /.test(line));
    expect(headings.map((line) => line.replace(/ [\d:-]+ [\d:]+$/, ""))).toEqual([
      "# QA session",
      "## Summary",
      "## Environment",
      "## Bugs",
      expect.stringMatching(/^### Bug 01: /),
      "## Console errors",
      "## Timeline",
      "## Other files",
    ]);
    expect(section(text, "## Bugs")).not.toMatch(/^!\[x\]/m);
  });
});

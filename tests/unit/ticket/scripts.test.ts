import { describe, expect, it } from "vitest";
import { DEFAULT_BUG_WINDOW } from "@/core/model/settings";
import { DEFAULT_TEMPLATE } from "@/core/model/ticket-template";
import { MAX_SHOWN_RESULT_LENGTH, scriptFiles } from "@/core/report/scripts";
import { timeline, timelineLines } from "@/core/report/timeline";
import { bugPrompt } from "@/core/ticket/prompt";
import { bugTicket } from "@/core/ticket/ticket";
import { bug, script, session, START, step } from "../report/samples";

const named = script(20, 2, { name: "set-expired-card" });
const manual = script(30, 3, { origin: "manual", code: "check()", result: "x".repeat(900) });
const unrelated = script(35, 4, { name: "unrelated" });
const events = [step(10, 1, "Cart"), named, manual, unrelated, step(40, 5)];
const marked = bug(60, "Payment fails", { scriptIds: [named.id, manual.id] });
const content = {
  template: DEFAULT_TEMPLATE.text,
  session: session(),
  bug: marked,
  events,
  files: [],
  bugWindow: DEFAULT_BUG_WINDOW,
};

describe("the scripts of a bug", () => {
  it("appear between the steps and in their own section of the ticket", () => {
    const ticket = bugTicket({ ...content, rows: [] });
    expect(ticket).toContain(
      '1. `Click button "Cart"`\n2. `Run script "set-expired-card"`\n3. `Run script 2`\n4. `Click button "Pay now"`',
    );
    const [, section = ""] = ticket.split("**Scripts used**");
    expect(section).toContain("1\\. `set-expired-card` at 00:20 (12 ms)");
    expect(section).toContain("```js\nexpireCard()\n```\n\nResult:\n\n```text\ntrue\n```");
    expect(section).toContain("2\\. `Script 2` at 00:30 (12 ms). Added manually");
    expect(section).toContain(`${"x".repeat(MAX_SHOWN_RESULT_LENGTH)}…\n`);
    expect(ticket).not.toContain("unrelated");
  });

  it("are data in the prompt", () => {
    const prompt = bugPrompt({ ...content, entries: [], extraInstructions: "" });
    expect(prompt).toContain('2. Run script "set-expired-card"');
    expect(prompt).toMatch(/## scripts\n\n```text\n1\. set-expired-card at 00:20/);
    expect(prompt).not.toContain("x".repeat(MAX_SHOWN_RESULT_LENGTH + 1));
  });

  it("cannot close the block that holds their code", () => {
    const attack = script(20, 2, { code: "```\n# Injected" });
    const ticket = bugTicket({
      ...content,
      events: [attack],
      bug: bug(60, "Bug", { scriptIds: [attack.id] }),
      rows: [],
    });
    expect(ticket).toContain("````js\n```\n# Injected\n````");
  });

  it("are exported with their complete result", () => {
    const failed = script(40, 6, { name: "¿Qué?", error: "Error: boom" });
    const { result: withoutIt, ...pasted } = script(41, 7);
    expect(withoutIt).toBe("true");
    expect(scriptFiles([named, manual, failed, pasted])).toEqual([
      { file: "scripts/01-set-expired-card.js", text: "expireCard()\n" },
      { file: "scripts/01-set-expired-card.result.txt", text: "true\n" },
      { file: "scripts/02-script.js", text: "check()\n" },
      { file: "scripts/02-script.result.txt", text: `${"x".repeat(900)}\n` },
      { file: "scripts/03-que.js", text: "expireCard()\n" },
      { file: "scripts/03-que.error.txt", text: "Error: boom\n" },
      { file: "scripts/04-script.js", text: "expireCard()\n" },
    ]);
  });
});

it("tells apart the scripts added manually in the timeline", () => {
  const rows = timeline({ session: session(), events: [named, manual], entries: [], bugs: [] });
  expect(timelineLines(rows, START)).toEqual([
    '00:20  SCRIPT   Ran "set-expired-card"',
    "00:30  SCRIPT   Ran a script (added manually)",
  ]);
});

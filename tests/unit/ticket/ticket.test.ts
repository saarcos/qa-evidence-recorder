import { describe, expect, it } from "vitest";
import { DEFAULT_BUG_WINDOW } from "@/core/model/settings";
import type { SessionEvent } from "@/core/model/events";
import type { NetworkEntry } from "@/core/model/network";
import { DEFAULT_TEMPLATE } from "@/core/model/ticket-template";
import { timeline } from "@/core/report/timeline";
import { bugTicket, type TicketContent } from "@/core/ticket/ticket";
import { unknownVariables } from "@/core/ticket/template";
import { bug, gap, message, navigation, request, session, step } from "../report/samples";

interface Recorded extends Partial<TicketContent> {
  entries?: NetworkEntry[];
}

function ticket({ entries = [], events = [], ...content }: Recorded = {}) {
  const marked = content.bug ?? bug(60, "Payment fails");
  return bugTicket({
    template: DEFAULT_TEMPLATE.text,
    session: session(),
    bug: marked,
    events,
    rows: timeline({ session: session(), events, entries, bugs: [marked] }),
    files: ["screenshot.png", "report.md"],
    bugWindow: DEFAULT_BUG_WINDOW,
    ...content,
  });
}

const steps = (events: SessionEvent[]) => ticket({ template: "{{steps}}", events });

describe("the ticket of a bug", () => {
  it("fills the default template without help", () => {
    expect(unknownVariables(DEFAULT_TEMPLATE.text)).toEqual([]);
    const text = ticket({
      bug: bug(60, "Payment fails", { expected: "- Paid\n- Email sent" }),
      events: [step(50, 1), message(51, 2, "TypeError: boom"), message(5, 0, "Too early")],
      entries: [request(50, 3, 500)],
    });
    expect(text).toContain("**Title:** Payment fails\n");
    expect(text).toContain("**Summary:** [To complete]\n");
    expect(text).toContain("Expected: - Paid\n- Email sent\n");
    expect(text).toContain("Environment: Not detected | Build: Not detected\n");
    expect(text).toContain('1. `Click button "Pay now"`\n');
    expect(text).toContain("- `screenshot.png`\n- `report.md`\n");
    expect(text).toContain("Console errors (30 s before to 5 s after):\n\n```text\n00:51");
    expect(text).toContain("POST /api/orders -> 500 (412 ms)");
    expect(text).not.toContain("Too early");
    expect(text).not.toContain("Scripts used");
  });

  it("says when nothing failed around the bug", () => {
    expect(ticket({ template: "{{console_errors}} / {{failed_requests}}" })).toBe(
      "None recorded / None recorded\n",
    );
  });

  it("keeps text from the page inside code", () => {
    const text = ticket({
      template: "{{url}}\n{{steps}}\n{{evidence}}",
      bug: bug(60, "Bug", { url: "https://a.test/`x`", dialogMessage: "# {{title}}" }),
      events: [step(50, 1, "`<b>`\n# Title")],
    });
    expect(text).toContain("`` https://a.test/`x` ``");
    expect(text).toContain('1. ``Click button "`<b>` # Title"``');
    expect(text).toContain("- Message shown by the page: `# {{title}}`");
  });
});

describe("the repro steps", () => {
  it("are the last 15 before the bug, in order, and count the earlier ones", () => {
    const events = Array.from({ length: 17 }, (_, index) =>
      step(index + 1, index + 1, `Step ${String(index + 1)}`),
    );
    const lines = steps([step(61, 99, "After"), ...events.toReversed()])
      .trim()
      .split("\n");
    expect(lines).toHaveLength(17);
    expect(lines[0]).toBe("2 earlier steps are in report.md.");
    expect(lines[2]).toBe('1. `Click button "Step 3"`');
    expect(lines.at(-1)).toBe('15. `Click button "Step 17"`');
  });

  it("start with the full address of the first page shown", () => {
    const visits = Array.from({ length: 16 }, (_, index) =>
      navigation(index + 1, index + 1, `https://shop.test/${String(index + 1)}`),
    );
    const text = steps(visits);
    expect(text).toContain("1 earlier step is in report.md.");
    expect(text).toContain("1. `Navigate to https://shop.test/2`\n2. `Navigate to /3`");
  });

  it("warn when part of the recording is missing between them", () => {
    const warning = "Part of the recording is missing here.";
    expect(steps([step(1, 1), gap(2, 2, "tab-closed"), step(9, 3)])).toContain(warning);
    expect(steps([gap(1, 1, "tab-closed"), step(9, 2)])).not.toContain(warning);
  });

  it("are left to complete when there are none", () => {
    expect(steps([])).toBe("[To complete]\n");
  });
});

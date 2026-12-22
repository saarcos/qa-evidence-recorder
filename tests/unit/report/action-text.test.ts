import { describe, expect, it } from "vitest";
import type { NavigationEvent, StepEvent } from "@/core/model/events";
import { actionTexts } from "@/core/report/action-text";

const base = { id: "event", sessionId: "session", seq: 1, at: 0 };

const step = (changes: Partial<StepEvent>): StepEvent => ({
  ...base,
  type: "step",
  action: "click",
  element: "button",
  label: "Name",
  selector: "#name",
  url: "https://a.test/cart",
  ...changes,
});

const navigation = (url: string): NavigationEvent => ({
  ...base,
  type: "navigation",
  url,
  spa: false,
});

describe("steps", () => {
  it.each([
    [{ label: "Pay now" }, 'Click button "Pay now"'],
    [{ element: "element", label: "Desk lamp" }, 'Click "Desk lamp"'],
    [{ action: "fill", value: "Ana" }, 'Fill "Name" with "Ana"'],
    [{ action: "fill", value: "[hidden]" }, 'Fill "Name" with "[hidden]"'],
    [{ action: "fill", value: "" }, 'Clear "Name"'],
    [{ action: "select", value: "Ecuador" }, 'Select "Ecuador" in "Name"'],
    [{ action: "select" }, 'Select "Name"'],
    [{ action: "check" }, 'Check "Name"'],
    [{ action: "uncheck" }, 'Uncheck "Name"'],
    [{ action: "choose-file", value: "id.pdf" }, 'Choose "id.pdf" in "Name"'],
    [{ action: "submit", element: "form" }, 'Submit form "Name"'],
    [{ action: "press-enter" }, 'Press Enter in "Name"'],
    [{ action: "press-escape" }, "Press Escape"],
  ] satisfies [Partial<StepEvent>, string][])("%j", (changes, text) => {
    expect(actionTexts([step(changes)])).toEqual([text]);
  });
});

describe("navigation", () => {
  it("shows the whole address only when the site changes", () => {
    expect(
      actionTexts([
        navigation("https://a.test/"),
        navigation("https://a.test/orders?page=2#top"),
        step({}),
        navigation("https://a.test/cart"),
        navigation("https://b.test/approve"),
        navigation("about:blank"),
      ]),
    ).toEqual([
      "Navigate to https://a.test/",
      "Navigate to /orders?page=2#top",
      'Click button "Name"',
      "Navigate to /cart",
      "Navigate to https://b.test/approve",
      "Navigate to about:blank",
    ]);
  });
});

import { describe, expect, it } from "vitest";
import { stepDraft } from "@/core/normalize/step";

const step = {
  at: 1,
  action: "fill",
  element: "field",
  label: "Coupon",
  selector: "#coupon",
  value: "SAVE10",
  url: "https://a.test/",
};
const received = (payload: string) =>
  stepDraft({ name: "binding", executionContextId: 1, payload });

describe("step received from the page", () => {
  it("keeps only the known fields", () => {
    expect(received(JSON.stringify({ ...step, extra: true }))).toEqual({ type: "step", ...step });
  });

  it.each([
    "not json",
    "null",
    "[]",
    JSON.stringify({ ...step, at: "1" }),
    JSON.stringify({ ...step, action: "hover" }),
    JSON.stringify({ ...step, element: "window" }),
    JSON.stringify({ ...step, label: null }),
    JSON.stringify({ ...step, value: 5 }),
  ])("rejects %s", (payload) => {
    expect(received(payload)).toBeNull();
  });
});

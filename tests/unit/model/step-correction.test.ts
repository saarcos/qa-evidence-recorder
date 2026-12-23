import { expect, it } from "vitest";
import { HIDDEN_VALUE, type StepEvent } from "@/core/model/events";
import { correctStep } from "@/core/model/step-correction";

const step = (changes: Partial<StepEvent>): StepEvent => ({
  id: "step",
  sessionId: "a",
  seq: 1,
  at: 1_000,
  type: "step",
  action: "fill",
  element: "field",
  label: "field-3",
  selector: "#field-3",
  url: "https://a.test/",
  ...changes,
});

it("replaces the name and the value", () => {
  const original = step({ value: "SAVE10" });
  expect(correctStep(original, { label: "Coupon", value: "SAVE20" })).toEqual({
    ...original,
    label: "Coupon",
    value: "SAVE20",
  });
});

it.each([
  ["a hidden value", { value: HIDDEN_VALUE }],
  ["a cleared field", { value: "" }],
  ["a click", { action: "click" }],
] as const)("does not write a value on %s", (_case, changes) => {
  const original = step(changes);
  const corrected = correctStep(original, { label: "Coupon", value: "SAVE20" });
  expect(corrected).toEqual({ ...original, label: "Coupon" });
});

it("leaves Escape as it was, because its text has no name", () => {
  const original = step({ action: "press-escape" });
  expect(correctStep(original, { label: "Coupon" })).toEqual(original);
});

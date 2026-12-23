import { expect, it } from "vitest";
import { MAX_SCRIPT_LENGTH } from "@/core/model/script";
import { MAX_STEP_TEXT_LENGTH } from "@/core/model/step-correction";
import { parseMessage } from "@/platform/messaging/contract";

it.each([
  { type: "sync" },
  { type: "stop" },
  { type: "session-changed" },
  { type: "start", tabId: 7 },
  { type: "reconnect", tabId: 0 },
  { type: "set-build", sessionId: "a", value: "1.4.2" },
  { type: "mark-bug" },
  { type: "take-screenshot" },
  {
    type: "save-bug",
    sessionId: "a",
    bugId: "b",
    details: { title: "Payment fails", severity: "high", actual: "Error 500" },
  },
  { type: "delete-bug", sessionId: "a", bugId: "b" },
  { type: "correct-step", sessionId: "a", stepId: "b", correction: { label: "Coupon" } },
  {
    type: "correct-step",
    sessionId: "a",
    stepId: "b",
    correction: { label: "Coupon", value: "SAVE10" },
  },
  { type: "delete-step", sessionId: "a", stepId: "b" },
  { type: "run-script", source: { code: "1 + 1" } },
  { type: "run-script", source: { code: "1 + 1", name: "sum" } },
  { type: "add-script", sessionId: "a", script: { code: "1 + 1", at: 5, result: "2" } },
  { type: "link-script", sessionId: "a", bugId: "b", scriptId: "c", linked: false },
  { type: "delete-script", sessionId: "a", scriptId: "b" },
  { type: "delete-screenshot", sessionId: "a", screenshotId: "b" },
  { type: "delete-session", sessionId: "a" },
])("accepts $type", (message) => {
  expect(parseMessage(message)).toEqual(message);
});

it.each([
  undefined,
  null,
  "start",
  42,
  [],
  {},
  { type: "delete-everything" },
  { type: "start" },
  { type: "start", tabId: "7" },
  { type: "start", tabId: -1 },
  { type: "start", tabId: 1.5 },
  { type: "reconnect", tabId: NaN },
  { type: "set-build", sessionId: "a" },
  { type: "set-build", sessionId: "a", value: "x".repeat(201) },
  ...[
    undefined,
    { severity: "high" },
    { title: "  ", severity: "high" },
    { title: "x".repeat(201), severity: "high" },
    { title: "Payment fails", severity: "urgent" },
    { title: "Payment fails", severity: "high", actual: 500 },
  ].map((details) => ({ type: "save-bug", sessionId: "a", bugId: "b", details })),
  ...[
    undefined,
    {},
    { label: " " },
    { label: "x".repeat(MAX_STEP_TEXT_LENGTH + 1) },
    { label: "Coupon", value: "" },
    { label: "Coupon", value: 10 },
  ].map((correction) => ({ type: "correct-step", sessionId: "a", stepId: "b", correction })),
  { type: "delete-bug", sessionId: "a" },
  { type: "delete-step", sessionId: "a", stepId: 1 },
  { type: "run-script", source: { code: " " } },
  { type: "run-script", source: { code: "x".repeat(MAX_SCRIPT_LENGTH + 1) } },
  { type: "run-script", source: { code: "1", name: "" } },
  { type: "add-script", sessionId: "a", script: { code: "1" } },
  { type: "add-script", sessionId: "a", script: { code: "1", at: NaN } },
  { type: "link-script", sessionId: "a", bugId: "b", scriptId: "c", linked: "no" },
  { type: "delete-script", sessionId: "a" },
  { type: "delete-screenshot", screenshotId: "b" },
  { type: "delete-session" },
])("rejects %j", (message) => {
  expect(parseMessage(message)).toBeNull();
});

it("drops fields that are not part of the message", () => {
  expect(parseMessage({ type: "stop", tabId: 7 })).toEqual({ type: "stop" });
});

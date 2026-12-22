import { expect, it } from "vitest";
import { parseMessage } from "@/platform/messaging/contract";

it.each([
  { type: "sync" },
  { type: "stop" },
  { type: "session-changed" },
  { type: "start", tabId: 7 },
  { type: "reconnect", tabId: 0 },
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
])("rejects %j", (message) => {
  expect(parseMessage(message)).toBeNull();
});

it("drops fields that are not part of the message", () => {
  expect(parseMessage({ type: "stop", tabId: 7 })).toEqual({ type: "stop" });
});

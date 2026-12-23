import type { Bug } from "@/core/model/bug";
import type {
  ConsoleEvent,
  GapEvent,
  NavigationEvent,
  ScriptEvent,
  StepEvent,
} from "@/core/model/events";
import type { NetworkEntry } from "@/core/model/network";
import type { Session } from "@/core/model/session";

export const START = Date.UTC(2026, 11, 23, 14, 0, 0);
const second = (seconds: number) => START + seconds * 1_000;

const base = (seconds: number, seq: number) => ({
  id: `event-${String(seq)}`,
  sessionId: "s",
  seq,
  at: second(seconds),
});

export const session = (changes: Partial<Session> = {}): Session => ({
  id: "s",
  schemaVersion: 1,
  status: "stopped",
  tabId: null,
  site: "shop.test",
  startedAt: START,
  endedAt: second(90),
  environment: null,
  uncapturedChannels: [],
  build: { value: null, source: "none" },
  ...changes,
});

export const step = (seconds: number, seq: number, label = "Pay now"): StepEvent => ({
  ...base(seconds, seq),
  type: "step",
  action: "click",
  element: "button",
  label,
  selector: "button",
  url: "https://shop.test/checkout",
});

export const navigation = (seconds: number, seq: number, url: string): NavigationEvent => ({
  ...base(seconds, seq),
  type: "navigation",
  url,
  spa: false,
});

export const script = (
  seconds: number,
  seq: number,
  changes: Partial<ScriptEvent> = {},
): ScriptEvent => ({
  ...base(seconds, seq),
  type: "script",
  origin: "panel",
  code: "expireCard()",
  result: "true",
  durationMs: 12,
  url: "https://shop.test/checkout",
  ...changes,
});

export const message = (
  seconds: number,
  seq: number,
  text: string,
  changes: Partial<ConsoleEvent> = {},
): ConsoleEvent => ({
  ...base(seconds, seq),
  type: "console",
  level: "error",
  text,
  ...changes,
});

export const gap = (
  seconds: number,
  seq: number,
  reason: GapEvent["reason"],
  resumed?: number,
): GapEvent => ({
  ...base(seconds, seq),
  type: "gap",
  reason,
  ...(resumed !== undefined && { resumedAt: second(resumed) }),
});

export const request = (
  seconds: number,
  seq: number,
  status: number,
  changes: Partial<NetworkEntry> = {},
): NetworkEntry => ({
  id: `entry-${String(seq)}`,
  sessionId: "s",
  seq,
  requestId: String(seq),
  hop: 0,
  state: "finished",
  startedAt: second(seconds),
  durationMs: 412,
  resourceType: "Fetch",
  request: { method: "POST", url: "https://shop.test/api/orders", headers: [] },
  response: { status, statusText: "", headers: [] },
  ...changes,
});

export const bug = (seconds: number, title: string, changes: Partial<Bug> = {}): Bug => ({
  id: `bug-${String(seconds)}`,
  sessionId: "s",
  status: "ready",
  markedAt: second(seconds),
  url: "https://shop.test/checkout",
  capture: "taken",
  title,
  severity: "high",
  screenshotIds: [],
  scriptIds: [],
  ...changes,
});

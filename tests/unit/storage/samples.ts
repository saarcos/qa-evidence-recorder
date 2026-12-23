import type { Bug, Screenshot } from "@/core/model/bug";
import type { ConsoleLevel, SessionEvent } from "@/core/model/events";
import type { NetworkEntry } from "@/core/model/network";
import type { Session } from "@/core/model/session";
import {
  redactBug,
  redactEvent,
  redactNetworkEntry,
  redactScreenshot,
  redactSession,
} from "@/core/redaction/redact";

const options = { createId: () => crypto.randomUUID() };

export function session(id: string, changes: Partial<Session> = {}) {
  return redactSession(
    {
      id,
      schemaVersion: 1,
      status: "recording",
      tabId: 1,
      startedAt: 1_000,
      environment: {
        browser: "Chrome 159",
        operatingSystem: "Windows 11",
        viewport: { width: 1200, height: 700 },
        zoom: 1,
        devicePixelRatio: 1,
        language: "en",
        timeZone: "America/Guayaquil",
      },
      uncapturedChannels: [],
      build: { value: null, source: "none" },
      ...changes,
    },
    options,
  ).data;
}

export function consoleEvent(sessionId: string, seq: number, level: ConsoleLevel = "log") {
  const event: SessionEvent = {
    id: `${sessionId}-event-${String(seq)}`,
    sessionId,
    seq,
    at: 1_000,
    type: "console",
    level,
    text: `message ${String(seq)}`,
  };
  return redactEvent(event, options).data;
}

export function navigationEvent(sessionId: string, seq: number) {
  const event: SessionEvent = {
    id: `${sessionId}-event-${String(seq)}`,
    sessionId,
    seq,
    at: 1_000,
    type: "navigation",
    url: `https://a.test/${String(seq)}`,
    spa: false,
  };
  return redactEvent(event, options).data;
}

export function stepEvent(sessionId: string, seq: number) {
  const event: SessionEvent = {
    id: `${sessionId}-event-${String(seq)}`,
    sessionId,
    seq,
    at: 1_000,
    type: "step",
    action: "click",
    element: "button",
    label: `Button ${String(seq)}`,
    selector: "button",
    url: "https://a.test/",
  };
  return redactEvent(event, options).data;
}

export function networkEntry(sessionId: string, seq: number, changes: Partial<NetworkEntry> = {}) {
  return redactNetworkEntry(
    {
      id: `${sessionId}-entry-${String(seq)}`,
      sessionId,
      seq,
      requestId: `request-${String(seq)}`,
      hop: 0,
      state: "pending",
      startedAt: 1_000,
      resourceType: "Fetch",
      request: { method: "GET", url: "https://a.test/", headers: [] },
      ...changes,
    },
    options,
  ).data;
}

export function bug(sessionId: string, markedAt: number) {
  const value: Bug = {
    id: `${sessionId}-bug-${String(markedAt)}`,
    sessionId,
    status: "draft",
    markedAt,
    url: "https://a.test/",
    title: "",
    severity: "medium",
    capture: "taken",
    screenshotIds: [],
    scriptIds: [],
  };
  return redactBug(value, options).data;
}

export function screenshot(sessionId: string, takenAt: number) {
  const value: Screenshot = {
    id: `${sessionId}-screenshot-${String(takenAt)}`,
    sessionId,
    takenAt,
    url: "https://a.test/",
    image: new Blob(["image"], { type: "image/png" }),
  };
  return redactScreenshot(value, options).data;
}

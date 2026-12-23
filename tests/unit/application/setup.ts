import "fake-indexeddb/auto";
import { vi } from "vitest";
import type { SessionDescriber } from "@/application/describe-session";
import { createEventPipeline } from "@/application/event-pipeline";
import type { DebuggerPort, SecretVault, SettingsStore } from "@/application/ports";
import { createSessionController } from "@/application/session-controller";
import type { EventDraft } from "@/core/model/draft";
import { DEFAULT_BUG_WINDOW, type Settings } from "@/core/model/settings";
import { DEFAULT_TEMPLATE } from "@/core/model/ticket-template";
import type { RecoverableToken } from "@/core/redaction/markers";
import { createDatabaseConnection } from "@/platform/storage/database";
import { createSessionStore } from "@/platform/storage/session-store";

function memoryVault(): SecretVault {
  const saved = new Map<string, RecoverableToken[]>();
  return {
    add: (sessionId, tokens) => {
      saved.set(sessionId, [...(saved.get(sessionId) ?? []), ...tokens]);
      return Promise.resolve({ unstoredIds: [] });
    },
    tokens: (sessionId) => Promise.resolve(saved.get(sessionId) ?? []),
    clear: (sessionId) => {
      saved.delete(sessionId);
      return Promise.resolve();
    },
  };
}

export function memorySettings(saved: Partial<Settings> = {}): SettingsStore {
  let current: Settings = {
    bugWindow: DEFAULT_BUG_WINDOW,
    buildRules: [],
    manualBuilds: {},
    redactionKeys: [],
    ticketTemplates: [DEFAULT_TEMPLATE],
    lastTemplateId: null,
    extraInstructions: "",
    savedScripts: [],
    ...saved,
  };
  return {
    read: () => Promise.resolve(current),
    save: (changes) => {
      current = { ...current, ...changes };
      return Promise.resolve();
    },
  };
}

const unavailableBody: DebuggerPort["responseBody"] = (_tabId, { mimeType }) =>
  Promise.resolve({ kind: "omitted", mimeType, reason: "unavailable" });

function fakeConnection() {
  const connected = new Set<number>();
  return {
    connected,
    connect: vi.fn<DebuggerPort["connect"]>((tabId) => {
      connected.add(tabId);
      return Promise.resolve();
    }),
    disconnect: vi.fn<DebuggerPort["disconnect"]>((tabId) => {
      connected.delete(tabId);
      return Promise.resolve();
    }),
    isConnected: (tabId: number) => Promise.resolve(connected.has(tabId)),
    identifyPage: () => Promise.reject(new Error("Not described")),
    pageEnvironment: () => Promise.reject(new Error("Not described")),
    readBuild: () => Promise.resolve(null),
    pageUrl: vi.fn<DebuggerPort["pageUrl"]>(() => Promise.resolve("https://a.test/cart")),
    captureScreenshot: vi.fn<DebuggerPort["captureScreenshot"]>(() =>
      Promise.resolve(new Blob(["image"], { type: "image/png" })),
    ),
    requestBody: vi.fn<DebuggerPort["requestBody"]>(unavailableBody),
    responseBody: vi.fn<DebuggerPort["responseBody"]>(unavailableBody),
    runScript: vi.fn<DebuggerPort["runScript"]>(() => Promise.resolve({ result: "1" })),
    onDisconnected: () => undefined,
    onObserved: () => undefined,
  };
}

export function setup() {
  let time = 1_000;
  const clock = { now: () => ++time };
  const store = createSessionStore(createDatabaseConnection(crypto.randomUUID()));
  const vault = memoryVault();
  const connection = fakeConnection();
  const settings = memorySettings();
  const describer = {
    version: vi.fn<SessionDescriber["version"]>(() => Promise.resolve(null)),
    environment: vi.fn<SessionDescriber["environment"]>(() => Promise.resolve(null)),
  };
  const startWorker = () => {
    const pipeline = createEventPipeline({ store, vault, settings, clock });
    const controller = createSessionController({
      connection,
      store,
      vault,
      pipeline,
      describer,
      clock,
    });
    return { pipeline, controller };
  };
  return { store, vault, settings, describer, connection, startWorker, ...startWorker() };
}

export const consoleDraft = (text: string, at = 1_000): EventDraft => ({
  type: "console",
  at,
  level: "log",
  text,
});

import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { build } from "vite";
import type { browser } from "wxt/browser";
import type { SessionResult } from "@/application/session-controller";
import type { Bug } from "@/core/model/bug";
import type { SessionEvent } from "@/core/model/events";
import type { NetworkEntry } from "@/core/model/network";
import type { Session } from "@/core/model/session";
import type { HarnessRequest } from "../fixtures/session-harness/background.ts";
import { EXTENSION_PATH, test as base } from "./extension-fixture.ts";

declare const chrome: typeof browser;

const fromRoot = (path: string) => fileURLToPath(new URL(`../../${path}`, import.meta.url));

export interface Recorder {
  start: (tabId: number) => Promise<SessionResult>;
  reconnect: (tabId: number) => Promise<SessionResult>;
  loseConnection: (tabId: number) => Promise<void>;
  stop: () => Promise<SessionResult>;
  log: (sessionId: string, texts: string[]) => Promise<void>;
  sessions: () => Promise<Session[]>;
  events: (sessionId: string) => Promise<SessionEvent[]>;
  bugs: (sessionId: string) => Promise<Bug[]>;
  network: (sessionId: string) => Promise<NetworkEntry[]>;
  stored: () => Promise<{ disk: string; memory: string }>;
  openTab: (url: string) => Promise<{ page: Page; tabId: number }>;
  workerId: () => Promise<string>;
  killWorker: () => Promise<void>;
}

export const test = base.extend<{ panel: Page; recorder: Recorder }, { harnessPath: string }>({
  harnessPath: [
    async ({}, use) => {
      const directory = await mkdtemp(join(tmpdir(), "session-harness-"));
      await cp(EXTENSION_PATH, directory, { recursive: true });
      await build({
        configFile: false,
        logLevel: "warn",
        resolve: { alias: { "@": fromRoot("src") } },
        build: {
          outDir: directory,
          emptyOutDir: false,
          lib: {
            entry: fromRoot("tests/fixtures/session-harness/background.ts"),
            formats: ["iife"],
            name: "harness",
            fileName: () => "background.js",
          },
        },
      });
      await use(directory);
      await rm(directory, { recursive: true });
    },
    { scope: "worker" },
  ],
  extensionPath: async ({ harnessPath }, use) => {
    await use(harnessPath);
  },
  panel: async ({ context, extensionId }, use) => {
    const panel = await context.newPage();
    await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
    await use(panel);
  },
  recorder: async ({ context, panel: control }, use) => {
    const request = async <T>(message: HarnessRequest) => {
      const { answer, error } = await control.evaluate(
        (sent) =>
          new Promise<{ answer?: unknown; error?: string }>((resolve, reject) => {
            const port = chrome.runtime.connect();
            port.onMessage.addListener((received: { answer?: unknown; error?: string }) => {
              port.disconnect();
              resolve(received);
            });
            port.onDisconnect.addListener(() => {
              reject(new Error("The worker stopped before answering"));
            });
            port.postMessage(sent);
          }),
        message,
      );
      if (error !== undefined) throw new Error(error);
      return answer as T;
    };

    await use({
      start: (tabId) => request({ type: "start", tabId }),
      reconnect: (tabId) => request({ type: "reconnect", tabId }),
      loseConnection: async (tabId) => {
        await request({ type: "lose-connection", tabId });
      },
      stop: () => request({ type: "stop" }),
      log: async (sessionId, texts) => {
        await request({ type: "log", sessionId, texts });
      },
      sessions: () => request({ type: "sessions" }),
      events: (sessionId) => request({ type: "events", sessionId }),
      bugs: (sessionId) => request({ type: "bugs", sessionId }),
      network: (sessionId) => request({ type: "network", sessionId }),
      stored: () =>
        control.evaluate(async () => {
          const settled = <T>(pending: IDBRequest<T>) =>
            new Promise<T>((resolve, reject) => {
              pending.onsuccess = () => {
                resolve(pending.result);
              };
              pending.onerror = () => {
                reject(new Error(pending.error?.message));
              };
            });
          const records: unknown[] = [];
          for (const { name } of await indexedDB.databases()) {
            const database = await settled(indexedDB.open(name ?? ""));
            for (const store of database.objectStoreNames) {
              records.push(await settled(database.transaction(store).objectStore(store).getAll()));
            }
            database.close();
          }
          return {
            disk: JSON.stringify(records),
            memory: JSON.stringify(await chrome.storage.session.get(null)),
          };
        }),
      workerId: () => request({ type: "worker-id" }),
      async openTab(url) {
        const page = await context.newPage();
        await page.goto(url);
        await page.bringToFront();
        const tabId = await control.evaluate(async () => {
          const [tab] = await chrome.tabs.query({
            active: true,
            lastFocusedWindow: true,
          });
          return tab?.id;
        });
        if (tabId === undefined) throw new Error("The new tab was not found");
        return { page, tabId };
      },
      async killWorker() {
        const session = await context.newCDPSession(control);
        const stopped = new Promise<void>((resolve) => {
          session.on("ServiceWorker.workerVersionUpdated", ({ versions }) => {
            if (versions.some(({ runningStatus }) => runningStatus === "stopped")) resolve();
          });
        });
        await session.send("ServiceWorker.enable");
        await session.send("ServiceWorker.stopAllWorkers");
        await stopped;
        await session.detach();
      },
    });
  },
});

export { expect } from "@playwright/test";

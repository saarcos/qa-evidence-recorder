import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { build } from "vite";
import type { browser } from "wxt/browser";
import type { SessionResult } from "@/application/session-controller";
import type { SessionEvent } from "@/core/model/events";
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
  openTab: (url: string) => Promise<{ page: Page; tabId: number }>;
  workerId: () => Promise<string>;
  killWorker: () => Promise<void>;
}

export const test = base.extend<{ recorder: Recorder }, { harnessPath: string }>({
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
  recorder: async ({ context, extensionId }, use) => {
    const control = await context.newPage();
    await control.goto(`chrome-extension://${extensionId}/sidepanel.html`);

    const request = async <T>(message: HarnessRequest) => {
      const answer = await control.evaluate(
        (sent) => chrome.runtime.sendMessage<HarnessRequest, unknown>(sent),
        message,
      );
      if (answer && typeof answer === "object" && "harnessError" in answer) {
        throw new Error(String(answer.harnessError));
      }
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

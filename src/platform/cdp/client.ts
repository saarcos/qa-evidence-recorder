import type { Browser } from "wxt/browser";
import type { ProtocolMapping } from "devtools-protocol/types/protocol-mapping";
import {
  RestrictedPageError,
  type Clock,
  type DebuggerPort,
  type Observation,
  type TabObservation,
} from "@/application/ports";
import { readRequestBody, readResponseBody } from "./bodies";
import { enableCaptureDomains } from "./domains";
import { identifyPage, pageEnvironment, readBuild } from "./environment";
import { evaluateScript, SCRIPT_TIMEOUT_MS } from "./evaluate";
import { createNavigationObserver } from "./main-frame";
import { observationsFrom } from "./observations";
import { createOwnTrafficFilter } from "./own-traffic";
import { installRecorder } from "./recorder";
import { captureScreenshot } from "./screenshot";

export type DebuggerApi = Pick<
  typeof Browser.debugger,
  "attach" | "detach" | "sendCommand" | "getTargets"
> & {
  onDetach: Pick<typeof Browser.debugger.onDetach, "addListener">;
  onEvent: Pick<typeof Browser.debugger.onEvent, "addListener">;
};

export interface CdpTarget {
  tabId: number;
  sessionId?: string;
}

type Commands = ProtocolMapping.Commands;
type FrameNavigated = ProtocolMapping.Events["Page.frameNavigated"][0];
type NavigatedWithinDocument = ProtocolMapping.Events["Page.navigatedWithinDocument"][0];

export type SendCommand = <Method extends keyof Commands>(
  target: CdpTarget,
  method: Method,
  ...params: Commands[Method]["paramsType"]
) => Promise<Commands[Method]["returnType"]>;

export class CommandTimeoutError extends Error {
  override readonly name = "CommandTimeoutError";
}

const PROTOCOL_VERSION = "1.3";
const COMMAND_TIMEOUT_MS = 10_000;
const SCRIPT_GRACE_MS = 500;

const STILL_RUNNING = "Stopped waiting after 10 s. The script may still be running in the page.";
const CUT_BY_CHROME = "Chrome stopped the script after 10 s.";
const PAGE_LEFT = "The page changed or closed before the script finished.";

const messageMatches = (error: unknown, pattern: RegExp) =>
  error instanceof Error && pattern.test(error.message);

const isNotConnected = (error: unknown) =>
  messageMatches(error, /is not attached|no tab with given id/i);

const isRestricted = (error: unknown) =>
  messageMatches(error, /^cannot access (a|contents of) |extensions gallery/i);

const isTaken = (error: unknown) => messageMatches(error, /already attached/i);

const isPageLeft = (error: unknown) =>
  messageMatches(error, /navigated or closed|context was destroyed|detached while handling/i);

function interruptionText(error: unknown, elapsedMs: number): string {
  if (error instanceof CommandTimeoutError) return STILL_RUNNING;
  if (isPageLeft(error)) return PAGE_LEFT;
  if (elapsedMs >= SCRIPT_TIMEOUT_MS && messageMatches(error, /internal error/i)) {
    return CUT_BY_CHROME;
  }
  return error instanceof Error ? error.message : String(error);
}

async function withTimeout<T>(command: string, limitMs: number, result: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new CommandTimeoutError(`${command} did not respond in ${String(limitMs)} ms`));
    }, limitMs);
  });
  try {
    return await Promise.race([result, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

interface ClientDependencies {
  api: DebuggerApi;
  clock: Clock;
  loadRecorder: () => Promise<string>;
  timeoutMs?: number;
  scriptTimeoutMs?: number;
}

export function createCdpClient({
  api,
  clock,
  loadRecorder,
  timeoutMs = COMMAND_TIMEOUT_MS,
  scriptTimeoutMs = SCRIPT_TIMEOUT_MS + SCRIPT_GRACE_MS,
}: ClientDependencies): DebuggerPort {
  const listeners: ((observed: TabObservation) => void)[] = [];
  const sendWithin = (limitMs: number) =>
    ((target, method, params?: Record<string, unknown>) =>
      withTimeout(method, limitMs, api.sendCommand(target, method, params))) as SendCommand;
  const send = sendWithin(timeoutMs);
  const isOwnTraffic = createOwnTrafficFilter();
  const navigation = createNavigationObserver(send);

  function notify(tabId: number, observations: (Observation | null)[]): void {
    for (const observation of observations) {
      if (!observation) continue;
      for (const listener of listeners) listener({ tabId, observation });
    }
  }

  async function startCapture(tabId: number): Promise<void> {
    const script = await loadRecorder();
    await enableCaptureDomains(send, { tabId });
    notify(tabId, [await navigation.start(tabId, clock.now())]);
    await installRecorder(send, { tabId }, script);
  }

  const attach = (tabId: number) =>
    withTimeout("attach", timeoutMs, api.attach({ tabId }, PROTOCOL_VERSION));

  async function disconnect(tabId: number): Promise<void> {
    try {
      await withTimeout("detach", timeoutMs, api.detach({ tabId }));
    } catch (error) {
      if (!isNotConnected(error)) throw error;
    }
  }

  async function attachReplacingOwn(tabId: number): Promise<void> {
    try {
      await attach(tabId);
    } catch (error) {
      if (!isTaken(error)) throw error;
      await disconnect(tabId);
      await attach(tabId);
    }
  }

  api.onEvent.addListener(({ tabId }, method, params) => {
    if (tabId === undefined || isOwnTraffic(method, params ?? {})) return;
    const now = clock.now();
    notify(tabId, observationsFrom(method, params, now));
    if (method === "Page.frameNavigated") {
      notify(tabId, [navigation.loaded(tabId, params as unknown as FrameNavigated, now)]);
    }
    if (method === "Page.navigatedWithinDocument") {
      void navigation
        .movedWithinDocument(tabId, params as unknown as NavigatedWithinDocument, now)
        .then((observation) => {
          notify(tabId, [observation]);
        });
    }
  });

  return {
    disconnect,

    async connect(tabId) {
      try {
        await attachReplacingOwn(tabId);
      } catch (error) {
        if (isRestricted(error)) throw new RestrictedPageError("Chrome blocks this page");
        throw error;
      }
      try {
        await startCapture(tabId);
      } catch (error) {
        await disconnect(tabId);
        throw error;
      }
    },

    async isConnected(tabId) {
      try {
        await send({ tabId }, "Page.getNavigationHistory");
        return true;
      } catch (error) {
        if (error instanceof CommandTimeoutError) return true;
        if (isNotConnected(error)) return false;
        throw error;
      }
    },

    identifyPage: (tabId) => identifyPage(send, tabId),

    pageEnvironment: (tabId) => pageEnvironment(send, tabId),

    readBuild: (tabId, source) => readBuild(send, tabId, source),

    async pageUrl(tabId) {
      const targets = await withTimeout("getTargets", timeoutMs, api.getTargets());
      const target = targets.find((candidate) => candidate.tabId === tabId);
      if (!target) throw new Error("The tab is no longer open");
      return target.url;
    },

    async runScript(tabId, code) {
      const startedAt = clock.now();
      try {
        return await evaluateScript(send, sendWithin(scriptTimeoutMs), tabId, code);
      } catch (error) {
        if (isNotConnected(error)) throw error;
        return { error: interruptionText(error, clock.now() - startedAt) };
      }
    },

    captureScreenshot: (tabId) => captureScreenshot(send, tabId),

    requestBody: (tabId, request) => readRequestBody(send, { tabId }, request),

    responseBody: (tabId, request) => readResponseBody(send, { tabId }, request),

    onObserved(listener) {
      listeners.push(listener);
    },

    onDisconnected(listener) {
      api.onDetach.addListener(({ tabId }, reason) => {
        if (tabId === undefined) return;
        listener({
          tabId,
          reason: reason === "target_closed" ? "tab-closed" : "debugger-detached",
        });
      });
    },
  };
}

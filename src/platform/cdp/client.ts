import type { Browser } from "wxt/browser";
import type { ProtocolMapping } from "devtools-protocol/types/protocol-mapping";
import { RestrictedPageError, type Clock, type DebuggerPort } from "@/application/ports";
import { readRequestBody, readResponseBody } from "./bodies";
import { enableCaptureDomains } from "./domains";
import { observationsFrom } from "./observations";

export type DebuggerApi = Pick<typeof Browser.debugger, "attach" | "detach" | "sendCommand"> & {
  onDetach: Pick<typeof Browser.debugger.onDetach, "addListener">;
  onEvent: Pick<typeof Browser.debugger.onEvent, "addListener">;
};

export interface CdpTarget {
  tabId: number;
  sessionId?: string;
}

type Commands = ProtocolMapping.Commands;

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

const messageMatches = (error: unknown, pattern: RegExp) =>
  error instanceof Error && pattern.test(error.message);

const isNotConnected = (error: unknown) =>
  messageMatches(error, /is not attached|no tab with given id/i);

const isRestricted = (error: unknown) =>
  messageMatches(error, /^cannot access (a|contents of) |extensions gallery/i);

const isTaken = (error: unknown) => messageMatches(error, /already attached/i);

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

export function createCdpClient(
  api: DebuggerApi,
  clock: Clock,
  timeoutMs = COMMAND_TIMEOUT_MS,
): DebuggerPort {
  const send = ((target, method, params?: Record<string, unknown>) =>
    withTimeout(method, timeoutMs, api.sendCommand(target, method, params))) as SendCommand;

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
        await enableCaptureDomains(send, { tabId });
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

    requestBody: (tabId, request) => readRequestBody(send, { tabId }, request),

    responseBody: (tabId, request) => readResponseBody(send, { tabId }, request),

    onObserved(listener) {
      api.onEvent.addListener(({ tabId }, method, params) => {
        if (tabId === undefined) return;
        for (const observation of observationsFrom(method, params, clock.now())) {
          listener({ tabId, observation });
        }
      });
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

import type { PageEnvironment, PageIdentity } from "@/application/ports";
import type { BuildSource } from "@/core/model/settings";
import { BUILD_NAMES, buildValue, endpointBuild } from "@/core/normalize/build";
import type { SendCommand } from "./client";
import { OWN_SCRIPT_URL } from "./own-traffic";

const WORLD_NAME = "qa-evidence-recorder-environment";
const ENDPOINT_TIMEOUT_MS = 3_000;
const RESIZE_LIMIT_MS = 1_000;
const RESIZE_QUIET_MS = 200;
const MAX_ENDPOINT_CHARACTERS = 100_000;

interface IdentityReading {
  site: string;
  metas: { name: string; content: string }[];
}

function readIdentity(): IdentityReading {
  return {
    site: location.host,
    metas: Array.from(document.querySelectorAll("meta[name]"), (meta) => ({
      name: (meta.getAttribute("name") ?? "").toLowerCase(),
      content: meta.getAttribute("content") ?? "",
    })),
  };
}

async function readSettledEnvironment(limitMs: number, quietMs: number): Promise<PageEnvironment> {
  await new Promise<void>((resolve) => {
    const resized = () => {
      clearTimeout(timer);
      timer = setTimeout(finish, quietMs);
    };
    const finish = () => {
      removeEventListener("resize", resized);
      resolve();
    };
    let timer = setTimeout(finish, limitMs);
    addEventListener("resize", resized);
  });
  return {
    viewport: { width: innerWidth, height: innerHeight },
    devicePixelRatio,
    language: navigator.language,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
}

function readSelector(selector: string): string | null {
  const element = document.querySelector(selector);
  return element && (element.getAttribute("content") ?? element.textContent);
}

async function readEndpoint(
  path: string,
  timeoutMs: number,
  limit: number,
): Promise<string | null> {
  const url = new URL(path, location.origin);
  if (url.origin !== location.origin) return null;
  const response = await fetch(url, {
    mode: "same-origin",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  return response.ok ? (await response.text()).slice(0, limit) : null;
}

const callTo = <Arguments extends (string | number)[]>(
  read: (...values: Arguments) => unknown,
  ...values: Arguments
) =>
  `(${read.toString()})(${values.map((value) => JSON.stringify(value)).join()})\n//# sourceURL=${OWN_SCRIPT_URL}`;

async function evaluateIsolated(
  send: SendCommand,
  tabId: number,
  expression: string,
): Promise<unknown> {
  const { frameTree } = await send({ tabId }, "Page.getFrameTree");
  const { executionContextId } = await send({ tabId }, "Page.createIsolatedWorld", {
    frameId: frameTree.frame.id,
    worldName: WORLD_NAME,
  });
  const { result, exceptionDetails } = await send({ tabId }, "Runtime.evaluate", {
    expression,
    contextId: executionContextId,
    awaitPromise: true,
    returnByValue: true,
  });
  if (exceptionDetails) throw new Error(exceptionDetails.text);
  return result.value;
}

async function readVariable(send: SendCommand, tabId: number, path: string): Promise<unknown> {
  const { result, exceptionDetails } = await send({ tabId }, "Runtime.evaluate", {
    expression: path,
    throwOnSideEffect: true,
    returnByValue: true,
    silent: true,
  });
  return exceptionDetails ? null : result.value;
}

export async function identifyPage(send: SendCommand, tabId: number): Promise<PageIdentity> {
  const reading = await evaluateIsolated(send, tabId, callTo(readIdentity));
  const { site, metas } = reading as IdentityReading;
  const candidates = BUILD_NAMES.flatMap((wanted) =>
    metas.filter(({ name }) => name === wanted).map(({ content }) => buildValue(content)),
  );
  return { site, metaBuild: candidates.find((value) => value !== null) ?? null };
}

export async function pageEnvironment(send: SendCommand, tabId: number): Promise<PageEnvironment> {
  const expression = callTo(readSettledEnvironment, RESIZE_LIMIT_MS, RESIZE_QUIET_MS);
  return (await evaluateIsolated(send, tabId, expression)) as PageEnvironment;
}

export async function readBuild(
  send: SendCommand,
  tabId: number,
  source: BuildSource,
): Promise<string | null> {
  switch (source.kind) {
    case "selector":
      return buildValue(await evaluateIsolated(send, tabId, callTo(readSelector, source.selector)));
    case "variable":
      return buildValue(await readVariable(send, tabId, source.path));
    case "endpoint": {
      const text = await evaluateIsolated(
        send,
        tabId,
        callTo(readEndpoint, source.path, ENDPOINT_TIMEOUT_MS, MAX_ENDPOINT_CHARACTERS),
      );
      return typeof text === "string" ? endpointBuild(text, source.field) : null;
    }
  }
}

import type { NetworkSignal } from "@/core/model/network-signal";
import {
  applySignal,
  changedEntries,
  isBodyExpected,
  isComplete,
  restoredRequest,
  untracked,
  type TrackedRequest,
} from "@/core/normalize/network-request";
import type { EventPipeline } from "./event-pipeline";
import type { DebuggerPort, SessionStore } from "./ports";
import { createSerialQueue } from "./serial-queue";

export interface RecordedTab {
  sessionId: string;
  tabId: number;
}

export interface NetworkRecorder {
  record: (tab: RecordedTab, signal: NetworkSignal) => Promise<void>;
  forget: () => Promise<void>;
}

interface RecorderDependencies {
  connection: Pick<DebuggerPort, "requestBody" | "responseBody">;
  store: SessionStore;
  pipeline: EventPipeline;
}

const createId = () => crypto.randomUUID();

const isBody = ({ type }: NetworkSignal) => type === "request-body" || type === "response-body";

export function createNetworkRecorder({
  connection,
  store,
  pipeline,
}: RecorderDependencies): NetworkRecorder {
  const inOrder = createSerialQueue();
  const active = new Map<string, TrackedRequest>();
  const loadingBodies = new Map<string, number>();

  async function trackedRequest(
    sessionId: string,
    signal: NetworkSignal,
  ): Promise<TrackedRequest | null> {
    const { requestId } = signal;
    const known = active.get(requestId);
    if (known) return known;
    if (isBody(signal)) return null;
    if (signal.type === "request" && !signal.redirect) return untracked();
    await pipeline.write(sessionId, {});
    const saved = await store.latestNetworkEntry(sessionId, requestId);
    return saved ? restoredRequest(saved) : untracked();
  }

  function bodyToLoad(
    tabId: number,
    signal: NetworkSignal,
    tracked: TrackedRequest,
  ): (() => Promise<NetworkSignal>) | null {
    const { requestId } = signal;
    const entry = tracked.hops.at(-1)?.entry;
    if (!entry) return null;
    const { hop, request, response } = entry;
    if (signal.type === "request" && signal.bodyIsSeparate) {
      const mimeType = request.body?.mimeType ?? "";
      return async () => ({
        type: "request-body",
        requestId,
        hop,
        body: await connection.requestBody(tabId, { requestId, mimeType }),
      });
    }
    if (signal.type === "finished" && isBodyExpected(entry)) {
      const mimeType = response?.body?.mimeType ?? "";
      return async () => ({
        type: "response-body",
        requestId,
        body: await connection.responseBody(tabId, { requestId, mimeType }),
      });
    }
    return null;
  }

  function track(signal: NetworkSignal, tracked: TrackedRequest, startsLoading: boolean): void {
    const { requestId } = signal;
    const loading =
      (loadingBodies.get(requestId) ?? 0) + Number(startsLoading) - Number(isBody(signal));
    if (loading === 0 && tracked.hops.length > 0 && isComplete(tracked)) {
      active.delete(requestId);
      loadingBodies.delete(requestId);
    } else {
      active.set(requestId, tracked);
      loadingBodies.set(requestId, loading);
    }
  }

  async function record(tab: RecordedTab, signal: NetworkSignal): Promise<void> {
    const { sessionId, tabId } = tab;
    const step = await inOrder(async () => {
      const before = await trackedRequest(sessionId, signal);
      if (!before) return null;
      const after = applySignal(before, signal, { sessionId, createId });
      const load = bodyToLoad(tabId, signal, after);
      track(signal, after, load !== null);
      const networkEntries = changedEntries(before, after);
      return { load, saved: networkEntries.length > 0 && { networkEntries } };
    });
    if (!step) return;
    await Promise.all([
      step.saved && pipeline.write(sessionId, step.saved),
      step.load?.().then((body) => record(tab, body)),
    ]);
  }

  return {
    record,
    forget: () =>
      inOrder(() => {
        active.clear();
        loadingBodies.clear();
        return Promise.resolve();
      }),
  };
}

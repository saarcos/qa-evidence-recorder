import type { NetworkEntryDraft } from "../model/draft";
import type { Header, NetworkEntry, NetworkTiming } from "../model/network";
import type { NetworkSignal, ReceivedResponse, ResponseTiming } from "../model/network-signal";
import { bodyBeforeLoading, MAX_BODY_BYTES, omittedBody } from "./body";
import { clockOffsetMs, epochMs } from "./clock";

interface Hop {
  entry: NetworkEntryDraft;
  sendsExtraInfo?: boolean;
  restored?: boolean;
}

export interface TrackedRequest {
  hops: Hop[];
  requestHeaders: Header[][];
  responseHeaders: Header[][];
  offsetMs?: number;
}

type Signal<Type extends NetworkSignal["type"]> = Extract<NetworkSignal, { type: Type }>;
type Ending = Signal<"finished"> | Signal<"failed">;

export interface SignalContext {
  sessionId: string;
  createId: () => string;
}

export const untracked = (): TrackedRequest => ({
  hops: [],
  requestHeaders: [],
  responseHeaders: [],
});

export const restoredRequest = (entry: NetworkEntry): TrackedRequest => ({
  ...untracked(),
  hops: [{ entry, restored: true }],
});

const extraInfoPosition = ({ hops }: TrackedRequest, hop: Hop) =>
  hop.sendsExtraInfo === false
    ? -1
    : hops.filter(({ sendsExtraInfo }) => sendsExtraInfo !== false).indexOf(hop);

function completeEntry(tracked: TrackedRequest, hop: Hop): NetworkEntryDraft {
  const { entry } = hop;
  const position = extraInfoPosition(tracked, hop);
  const requestHeaders = tracked.requestHeaders[position];
  const responseHeaders = tracked.responseHeaders[position];
  return {
    ...entry,
    ...(requestHeaders && { request: { ...entry.request, headers: requestHeaders } }),
    ...(entry.response &&
      responseHeaders && { response: { ...entry.response, headers: responseHeaders } }),
  };
}

export const entriesOf = (tracked: TrackedRequest): NetworkEntryDraft[] =>
  tracked.hops.map((hop) => completeEntry(tracked, hop));

export function changedEntries(before: TrackedRequest, after: TrackedRequest) {
  const isSame = (hop: Hop, index: number) => {
    const previous = before.hops[index];
    if (previous?.entry !== hop.entry) return false;
    const was = extraInfoPosition(before, previous);
    const is = extraInfoPosition(after, hop);
    return (
      before.requestHeaders[was] === after.requestHeaders[is] &&
      before.responseHeaders[was] === after.responseHeaders[is]
    );
  };
  return entriesOf(after).filter((_entry, index) => {
    const hop = after.hops[index];
    return hop !== undefined && !isSame(hop, index);
  });
}

export function isComplete(tracked: TrackedRequest): boolean {
  return tracked.hops.every((hop) => {
    if (hop.entry.state === "pending") return false;
    if (hop.sendsExtraInfo === false) return true;
    const position = extraInfoPosition(tracked, hop);
    return position in tracked.requestHeaders && position in tracked.responseHeaders;
  });
}

function timingUntilHeaders(
  { requestTime, blockedMs, ...steps }: ResponseTiming,
  startedAt: number,
  offsetMs: number | undefined,
): NetworkTiming {
  const queuedMs = offsetMs === undefined ? 0 : epochMs(requestTime, offsetMs) - startedAt;
  return { ...steps, blockedMs: Math.max(0, queuedMs) + blockedMs, receiveMs: 0 };
}

function withResponse(
  entry: NetworkEntryDraft,
  { status, statusText, headers, mimeType, timing }: ReceivedResponse,
  offsetMs: number | undefined,
): NetworkEntryDraft {
  const body = bodyBeforeLoading({
    method: entry.request.method,
    resourceType: entry.resourceType,
    status,
    mimeType,
  });
  return {
    ...entry,
    response: { status, statusText, headers, ...(body && { body }) },
    ...(timing && { timing: timingUntilHeaders(timing, entry.startedAt, offsetMs) }),
  };
}

function ended(
  entry: NetworkEntryDraft,
  state: "finished" | "failed",
  endedAt: number,
): NetworkEntryDraft {
  const durationMs = Math.max(0, endedAt - entry.startedAt);
  const { timing } = entry;
  if (!timing) return { ...entry, state, durationMs };
  const { blockedMs = 0, dnsMs = 0, connectMs = 0, sendMs, waitMs } = timing;
  const receiveMs = Math.max(0, durationMs - blockedMs - dnsMs - connectMs - sendMs - waitMs);
  return { ...entry, state, durationMs, timing: { ...timing, receiveMs } };
}

function redirected(
  tracked: TrackedRequest,
  hop: Hop,
  redirect: ReceivedResponse,
  endedAt: number,
  offsetMs: number,
): Hop {
  const entry = ended(withResponse(hop.entry, redirect, offsetMs), "finished", endedAt);
  if (entry.response) delete entry.response.body;
  if (!hop.restored) return { entry, sendsExtraInfo: redirect.sendsExtraInfo };
  const restored = { ...hop, entry };
  const current = { ...tracked, hops: [restored] };
  return { entry: completeEntry(current, restored), sendsExtraInfo: false };
}

function withRequest(
  tracked: TrackedRequest,
  signal: Signal<"request">,
  { sessionId, createId }: SignalContext,
): TrackedRequest {
  const offsetMs = clockOffsetMs(signal);
  const startedAt = epochMs(signal.timestamp, offsetMs);
  const last = tracked.hops.at(-1);
  const { redirect } = signal;
  const previous =
    last && redirect
      ? [...tracked.hops.slice(0, -1), redirected(tracked, last, redirect, startedAt, offsetMs)]
      : tracked.hops;
  const extraInfo = last?.restored && redirect ? { requestHeaders: [], responseHeaders: [] } : {};
  const entry: NetworkEntryDraft = {
    id: createId(),
    sessionId,
    requestId: signal.requestId,
    hop: last ? last.entry.hop + 1 : 0,
    state: "pending",
    startedAt,
    resourceType: signal.resourceType,
    request: signal.request,
  };
  return { ...tracked, ...extraInfo, hops: [...previous, { entry }], offsetMs };
}

function withLastHop(tracked: TrackedRequest, change: (hop: Hop) => Hop): TrackedRequest {
  const last = tracked.hops.at(-1);
  return last ? { ...tracked, hops: [...tracked.hops.slice(0, -1), change(last)] } : tracked;
}

const endedAt = ({ timestamp, observedAt }: Ending, { offsetMs }: TrackedRequest) =>
  offsetMs === undefined ? observedAt : epochMs(timestamp, offsetMs);

function finished(entry: NetworkEntryDraft, encodedBytes: number): NetworkEntryDraft {
  if (!isBodyExpected(entry) || encodedBytes <= MAX_BODY_BYTES) return entry;
  const { response } = entry;
  if (!response?.body) return entry;
  return {
    ...entry,
    response: { ...response, body: omittedBody(response.body.mimeType, "too-large") },
  };
}

export function isBodyExpected({ response }: NetworkEntryDraft): boolean {
  return response?.body?.kind === "omitted" && response.body.reason === "unavailable";
}

export function applySignal(
  tracked: TrackedRequest,
  signal: NetworkSignal,
  context: SignalContext,
): TrackedRequest {
  switch (signal.type) {
    case "request":
      return withRequest(tracked, signal, context);
    case "request-headers":
      return { ...tracked, requestHeaders: [...tracked.requestHeaders, signal.headers] };
    case "response-headers":
      return { ...tracked, responseHeaders: [...tracked.responseHeaders, signal.headers] };
    case "response":
      return withLastHop(tracked, (hop) => ({
        ...hop,
        entry: withResponse(
          { ...hop.entry, resourceType: signal.resourceType },
          signal.response,
          tracked.offsetMs,
        ),
        sendsExtraInfo: signal.response.sendsExtraInfo,
      }));
    case "finished":
      return withLastHop(tracked, (hop) => ({
        ...hop,
        entry: finished(
          ended(hop.entry, "finished", endedAt(signal, tracked)),
          signal.encodedBytes,
        ),
      }));
    case "failed":
      return withLastHop(tracked, (hop) => ({
        ...hop,
        entry: {
          ...ended(hop.entry, "failed", endedAt(signal, tracked)),
          error: signal.error,
        },
      }));
    case "request-body":
      return {
        ...tracked,
        hops: tracked.hops.map((hop) =>
          hop.entry.hop === signal.hop
            ? {
                ...hop,
                entry: { ...hop.entry, request: { ...hop.entry.request, body: signal.body } },
              }
            : hop,
        ),
      };
    case "response-body":
      return withLastHop(tracked, (hop) =>
        hop.entry.response
          ? {
              ...hop,
              entry: { ...hop.entry, response: { ...hop.entry.response, body: signal.body } },
            }
          : hop,
      );
  }
}

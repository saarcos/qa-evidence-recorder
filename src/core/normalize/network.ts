import type Protocol from "devtools-protocol";
import type { CapturedBody, Header } from "../model/network";
import type { NetworkSignal, ReceivedResponse, ResponseTiming } from "../model/network-signal";
import { capturedBody, omittedBody } from "./body";

type RequestEvent = Protocol.Network.RequestWillBeSentEvent;

const LOCAL_URL = /^(?:data|blob):/i;

function headerList(headers: Protocol.Network.Headers): Header[] {
  return Object.entries(headers).flatMap(([name, value]) =>
    value.split("\n").map((line) => ({ name, value: line })),
  );
}

const headerValue = (headers: Header[], wanted: string) =>
  headers.find(({ name }) => name.toLowerCase() === wanted)?.value ?? "";

function inlineBody(
  { postDataEntries = [] }: Protocol.Network.Request,
  mimeType: string,
): CapturedBody | null {
  const [entry, ...others] = postDataEntries;
  if (entry?.bytes === undefined || others.length > 0) return null;
  return capturedBody({ content: entry.bytes, base64Encoded: true }, mimeType);
}

function span(start: number, end: number): number | undefined {
  return start >= 0 && end >= start ? end - start : undefined;
}

function responseTiming(timing: Protocol.Network.ResourceTiming): ResponseTiming {
  const dnsMs = span(timing.dnsStart, timing.dnsEnd);
  const connectMs = span(timing.connectStart, timing.connectEnd);
  const tlsMs = span(timing.sslStart, timing.sslEnd);
  const firstStep = [timing.dnsStart, timing.connectStart, timing.sendStart].find(
    (start) => start >= 0,
  );
  return {
    requestTime: timing.requestTime,
    blockedMs: firstStep ?? 0,
    ...(dnsMs !== undefined && { dnsMs }),
    ...(connectMs !== undefined && { connectMs }),
    ...(tlsMs !== undefined && { tlsMs }),
    sendMs: span(timing.sendStart, timing.sendEnd) ?? 0,
    waitMs: span(timing.sendEnd, timing.receiveHeadersEnd) ?? 0,
  };
}

function receivedResponse(
  { status, statusText, headers, mimeType, timing }: Protocol.Network.Response,
  sendsExtraInfo: boolean,
): ReceivedResponse {
  return {
    status,
    statusText,
    headers: headerList(headers),
    mimeType,
    ...(timing && { timing: responseTiming(timing) }),
    sendsExtraInfo,
  };
}

export function requestSignal(event: RequestEvent): NetworkSignal | null {
  const { requestId, request, timestamp, wallTime, redirectResponse } = event;
  if (LOCAL_URL.test(request.url)) return null;
  const headers = headerList(request.headers);
  const mimeType = headerValue(headers, "content-type");
  const inline = inlineBody(request, mimeType);
  const bodyIsSeparate = request.hasPostData === true && inline === null;
  const body = inline ?? (bodyIsSeparate ? omittedBody(mimeType, "unavailable") : null);
  return {
    type: "request",
    requestId,
    timestamp,
    wallTime,
    resourceType: event.type ?? "Other",
    request: { method: request.method, url: request.url, headers, ...(body && { body }) },
    bodyIsSeparate,
    ...(redirectResponse && {
      redirect: receivedResponse(redirectResponse, event.redirectHasExtraInfo),
    }),
  };
}

export const requestHeadersSignal = ({
  requestId,
  headers,
}: Protocol.Network.RequestWillBeSentExtraInfoEvent): NetworkSignal => ({
  type: "request-headers",
  requestId,
  headers: headerList(headers),
});

export const responseSignal = ({
  requestId,
  type,
  response,
  hasExtraInfo,
}: Protocol.Network.ResponseReceivedEvent): NetworkSignal => ({
  type: "response",
  requestId,
  resourceType: type,
  response: receivedResponse(response, hasExtraInfo),
});

export const responseHeadersSignal = ({
  requestId,
  headers,
}: Protocol.Network.ResponseReceivedExtraInfoEvent): NetworkSignal => ({
  type: "response-headers",
  requestId,
  headers: headerList(headers),
});

export const finishedSignal = (
  { requestId, timestamp, encodedDataLength }: Protocol.Network.LoadingFinishedEvent,
  observedAt: number,
): NetworkSignal => ({
  type: "finished",
  requestId,
  timestamp,
  observedAt,
  encodedBytes: encodedDataLength,
});

export function failedSignal(
  event: Protocol.Network.LoadingFailedEvent,
  observedAt: number,
): NetworkSignal {
  const { requestId, timestamp, errorText, blockedReason, corsErrorStatus } = event;
  const reason = corsErrorStatus?.corsError ?? blockedReason;
  const error = [errorText, reason && `(${reason})`].filter(Boolean).join(" ");
  return { type: "failed", requestId, timestamp, observedAt, error: error || "Failed" };
}

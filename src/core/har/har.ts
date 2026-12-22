import type {
  CapturedBody,
  Header,
  NetworkEntry,
  NetworkRequest,
  NetworkResponse,
  OmissionReason,
} from "../model/network";
import { requestCookies, responseCookies } from "./cookies";

export interface HarCreator {
  name: string;
  version: string;
}

const UNKNOWN_SIZE = -1;
const NOT_APPLICABLE = -1;
const UNKNOWN_HTTP_VERSION = "unknown";

const OMISSIONS: Record<OmissionReason, string> = {
  binary: "Body omitted: it is not text",
  "too-large": "Body omitted: it is larger than 1 MB",
  unavailable: "Body omitted: Chrome did not provide it",
  "not-recorded": "Body omitted: only XHR and fetch responses are recorded",
};

const byteLength = (text: string) => new TextEncoder().encode(text).length;

const headerValue = (headers: Header[], wanted: string) =>
  headers.find(({ name }) => name.toLowerCase() === wanted)?.value ?? "";

function queryString(url: string): Header[] {
  const query = /^[^?#]*\?([^#]*)/.exec(url)?.[1] ?? "";
  return [...new URLSearchParams(query)].map(([name, value]) => ({ name, value }));
}

const postData = (body: CapturedBody) =>
  body.kind === "text"
    ? { mimeType: body.mimeType, params: [], text: body.text }
    : { mimeType: body.mimeType, params: [], text: "", comment: OMISSIONS[body.reason] };

function requestBodySize(body: CapturedBody | undefined): number {
  if (!body) return 0;
  return body.kind === "text" ? byteLength(body.text) : UNKNOWN_SIZE;
}

const harRequest = ({ method, url, headers, body }: NetworkRequest) => ({
  method,
  url,
  httpVersion: UNKNOWN_HTTP_VERSION,
  cookies: requestCookies(headers),
  headers,
  queryString: queryString(url),
  ...(body && { postData: postData(body) }),
  headersSize: UNKNOWN_SIZE,
  bodySize: requestBodySize(body),
});

function content(headers: Header[], body: CapturedBody | undefined) {
  const mimeType = body?.mimeType || headerValue(headers, "content-type") || "x-unknown";
  if (!body) return { size: 0, mimeType };
  return body.kind === "text"
    ? { size: byteLength(body.text), mimeType, text: body.text }
    : { size: 0, mimeType, comment: OMISSIONS[body.reason] };
}

const WITHOUT_RESPONSE: NetworkResponse = { status: 0, statusText: "", headers: [] };

const harResponse = (
  { status, statusText, headers, body }: NetworkResponse,
  error: string | undefined,
) => ({
  status,
  statusText,
  httpVersion: UNKNOWN_HTTP_VERSION,
  cookies: responseCookies(headers),
  headers,
  content: content(headers, body),
  redirectURL: headerValue(headers, "location"),
  headersSize: UNKNOWN_SIZE,
  bodySize: UNKNOWN_SIZE,
  ...(error !== undefined && { _error: error }),
});

function timings({ timing, durationMs = 0 }: NetworkEntry) {
  return {
    blocked: timing?.blockedMs ?? NOT_APPLICABLE,
    dns: timing?.dnsMs ?? NOT_APPLICABLE,
    connect: timing?.connectMs ?? NOT_APPLICABLE,
    ssl: timing?.tlsMs ?? NOT_APPLICABLE,
    send: timing?.sendMs ?? 0,
    wait: timing?.waitMs ?? durationMs,
    receive: timing?.receiveMs ?? 0,
  };
}

function totalTime({ blocked, dns, connect, send, wait, receive }: ReturnType<typeof timings>) {
  return [blocked, dns, connect, send, wait, receive].reduce(
    (total, phase) => total + Math.max(0, phase),
    0,
  );
}

function harEntry(entry: NetworkEntry) {
  const phases = timings(entry);
  return {
    startedDateTime: new Date(entry.startedAt).toISOString(),
    time: totalTime(phases),
    request: harRequest(entry.request),
    response: harResponse(entry.response ?? WITHOUT_RESPONSE, entry.error),
    cache: {},
    timings: phases,
    _resourceType: entry.resourceType.toLowerCase(),
    ...(entry.state === "pending" && {
      comment: "The request had not finished when the recording stopped",
    }),
  };
}

export const createHar = (entries: NetworkEntry[], creator: HarCreator) => ({
  log: { version: "1.2", creator, pages: [], entries: entries.map(harEntry) },
});

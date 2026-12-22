import type { CapturedBody, OmissionReason } from "../model/network";

export const MAX_BODY_BYTES = 1_048_576;

const TEXT_MIME =
  /^(?:text\/|multipart\/form-data|application\/(?:x-www-form-urlencoded|graphql|(?:x-)?javascript|x-ndjson))|[/+](?:json|xml)\b/i;
const MULTIPART = /^multipart\/form-data/i;
const EVENT_STREAM = /^text\/event-stream/i;
const RECORDED_RESOURCES = new Set(["XHR", "Fetch"]);
const WITHOUT_CONTENT = new Set([204, 205, 304]);

export interface RawBody {
  content: string;
  base64Encoded: boolean;
}

export const omittedBody = (mimeType: string, reason: OmissionReason): CapturedBody => ({
  kind: "omitted",
  mimeType,
  reason,
});

export const isEventStream = (mimeType: string) => EVENT_STREAM.test(mimeType);

const isText = (mimeType: string) => mimeType === "" || TEXT_MIME.test(mimeType);

function decoded(bytes: Uint8Array, mimeType: string): string | null {
  if (MULTIPART.test(mimeType)) return new TextDecoder().decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

export function capturedBody({ content, base64Encoded }: RawBody, mimeType: string): CapturedBody {
  if (!isText(mimeType)) return omittedBody(mimeType, "binary");
  const bytes = base64Encoded
    ? Uint8Array.from(atob(content), (character) => character.charCodeAt(0))
    : new TextEncoder().encode(content);
  if (bytes.length > MAX_BODY_BYTES) return omittedBody(mimeType, "too-large");
  const text = base64Encoded ? decoded(bytes, mimeType) : content;
  if (text === null || (text.includes("\0") && !MULTIPART.test(mimeType))) {
    return omittedBody(mimeType, "binary");
  }
  return { kind: "text", mimeType, text, truncated: false };
}

interface ResponseDescription {
  method: string;
  resourceType: string;
  status: number;
  mimeType: string;
}

export function bodyBeforeLoading(response: ResponseDescription): CapturedBody | undefined {
  const { method, resourceType, status, mimeType } = response;
  if (method === "HEAD" || WITHOUT_CONTENT.has(status)) return undefined;
  if (!RECORDED_RESOURCES.has(resourceType) || isEventStream(mimeType)) {
    return omittedBody(mimeType, "not-recorded");
  }
  return omittedBody(mimeType, isText(mimeType) ? "unavailable" : "binary");
}

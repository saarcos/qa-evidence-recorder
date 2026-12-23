export const FIRST_ERROR_STATUS = 400;

export interface Header {
  name: string;
  value: string;
}

export type OmissionReason = "binary" | "too-large" | "unavailable" | "not-recorded";

export type CapturedBody =
  | { kind: "text"; mimeType: string; text: string; truncated: boolean }
  | { kind: "omitted"; mimeType: string; reason: OmissionReason };

export interface NetworkTiming {
  blockedMs?: number;
  dnsMs?: number;
  connectMs?: number;
  tlsMs?: number;
  sendMs: number;
  waitMs: number;
  receiveMs: number;
}

export interface NetworkRequest {
  method: string;
  url: string;
  headers: Header[];
  body?: CapturedBody;
}

export interface NetworkResponse {
  status: number;
  statusText: string;
  headers: Header[];
  body?: CapturedBody;
}

export interface NetworkEntry {
  id: string;
  sessionId: string;
  seq: number;
  requestId: string;
  hop: number;
  state: "pending" | "finished" | "failed";
  startedAt: number;
  durationMs?: number;
  resourceType: string;
  request: NetworkRequest;
  response?: NetworkResponse;
  timing?: NetworkTiming;
  error?: string;
}

export const isFailedRequest = ({ state, response }: NetworkEntry) =>
  state === "failed" || (response !== undefined && response.status >= FIRST_ERROR_STATUS);

import type { CapturedBody, Header, NetworkRequest } from "./network";

export interface ResponseTiming {
  requestTime: number;
  blockedMs: number;
  dnsMs?: number;
  connectMs?: number;
  tlsMs?: number;
  sendMs: number;
  waitMs: number;
}

export interface ReceivedResponse {
  status: number;
  statusText: string;
  headers: Header[];
  mimeType: string;
  timing?: ResponseTiming;
  sendsExtraInfo: boolean;
}

export type NetworkSignal = { requestId: string } & (
  | {
      type: "request";
      timestamp: number;
      wallTime: number;
      resourceType: string;
      request: NetworkRequest;
      bodyIsSeparate: boolean;
      redirect?: ReceivedResponse;
    }
  | { type: "request-headers"; headers: Header[] }
  | { type: "response"; resourceType: string; response: ReceivedResponse }
  | { type: "response-headers"; headers: Header[] }
  | { type: "finished"; timestamp: number; observedAt: number; encodedBytes: number }
  | { type: "failed"; timestamp: number; observedAt: number; error: string }
  | { type: "request-body"; hop: number; body: CapturedBody }
  | { type: "response-body"; body: CapturedBody }
);

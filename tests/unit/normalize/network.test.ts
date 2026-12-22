import type Protocol from "devtools-protocol";
import { describe, expect, it } from "vitest";
import type { NetworkSignal } from "@/core/model/network-signal";
import { capturedBody, MAX_BODY_BYTES } from "@/core/normalize/body";
import {
  failedSignal,
  finishedSignal,
  requestHeadersSignal,
  requestSignal,
  responseHeadersSignal,
  responseSignal,
} from "@/core/normalize/network";
import {
  applySignal,
  entriesOf,
  isComplete,
  restoredRequest,
  untracked,
} from "@/core/normalize/network-request";

type Request = Protocol.Network.RequestWillBeSentEvent;

const EPOCH_S = 1_700_000_000;
const ID = "1";
const base64 = (text: string) => Buffer.from(text).toString("base64");

const response = (extra: Partial<Protocol.Network.Response> = {}) =>
  ({
    url: "https://a.test/",
    status: 200,
    statusText: "OK",
    headers: { "content-type": "application/json" },
    mimeType: "application/json",
    ...extra,
  }) as Protocol.Network.Response;

function sent(
  url: string,
  timestamp: number,
  request: Partial<Protocol.Network.Request> = {},
  extra: Partial<Request> = {},
) {
  return requestSignal({
    requestId: ID,
    timestamp,
    wallTime: EPOCH_S + timestamp,
    type: "Fetch",
    redirectHasExtraInfo: false,
    request: { url, method: "GET", headers: { Accept: "*/*" }, ...request },
    ...extra,
  } as Request);
}

const sentHeaders = (headers: Protocol.Network.Headers) =>
  requestHeadersSignal({
    requestId: ID,
    headers,
  } as Protocol.Network.RequestWillBeSentExtraInfoEvent);

const receivedHeaders = (headers: Protocol.Network.Headers) =>
  responseHeadersSignal({
    requestId: ID,
    headers,
  } as Protocol.Network.ResponseReceivedExtraInfoEvent);

const received = (
  hasExtraInfo = true,
  extra: Partial<Protocol.Network.Response> = {},
  type: Protocol.Network.ResourceType = "Fetch",
) =>
  responseSignal({
    requestId: ID,
    type,
    response: response(extra),
    hasExtraInfo,
  } as Protocol.Network.ResponseReceivedEvent);

const finished = (timestamp: number, encodedDataLength = 10) =>
  finishedSignal({ requestId: ID, timestamp, encodedDataLength }, 42);

let ids = 0;
const context = { sessionId: "s", createId: () => String(++ids) };

const track = (signals: (NetworkSignal | null)[], from = untracked()) =>
  signals.reduce(
    (tracked, signal) => (signal ? applySignal(tracked, signal, context) : tracked),
    from,
  );

describe("joining the events of a request", () => {
  const request = sent("https://a.test/", 10);
  const realRequest = sentHeaders({ Cookie: "sid=1" });
  const realResponse = receivedHeaders({ "Set-Cookie": "a=1\nb=2" });
  const orders: [string, (NetworkSignal | null)[]][] = [
    ["before", [realRequest, realResponse, request, received(), finished(11)]],
    ["between", [request, realRequest, realResponse, received(), finished(11)]],
    ["after", [request, received(), finished(11), realResponse, realRequest]],
  ];

  it.each(orders)("uses the real headers when they arrive %s", (_order, signals) => {
    const tracked = track(signals);
    expect(entriesOf(tracked)).toMatchObject([
      {
        hop: 0,
        state: "finished",
        request: { headers: [{ name: "Cookie", value: "sid=1" }] },
        response: {
          status: 200,
          headers: [
            { name: "Set-Cookie", value: "a=1" },
            { name: "Set-Cookie", value: "b=2" },
          ],
        },
      },
    ]);
    expect(isComplete(tracked)).toBe(true);
  });

  it("keeps the first headers and waits when the real ones do not arrive", () => {
    const tracked = track([request, received(), finished(11)]);
    expect(entriesOf(tracked)).toMatchObject([
      { state: "finished", request: { headers: [{ name: "Accept" }] } },
    ]);
    expect(isComplete(tracked)).toBe(false);
    expect(isComplete(track([request, received(false), finished(11)]))).toBe(true);
  });

  it("converts Chrome's clock to epoch milliseconds", () => {
    const [entry] = entriesOf(track([request, received(), finished(10.5)]));
    expect(entry?.startedAt).toBeCloseTo((EPOCH_S + 10) * 1_000, 0);
    expect(entry?.durationMs).toBeCloseTo(500, 0);
  });

  it("splits the duration into steps that add up", () => {
    const timing = {
      requestTime: 10.1,
      dnsStart: 5,
      dnsEnd: 15,
      connectStart: 15,
      connectEnd: 45,
      sslStart: 25,
      sslEnd: 45,
      sendStart: 45,
      sendEnd: 46,
      receiveHeadersEnd: 246,
    } as Protocol.Network.ResourceTiming;
    const [entry] = entriesOf(track([request, received(true, { timing }), finished(10.5)]));
    const steps = entry?.timing;
    expect(steps?.blockedMs).toBeCloseTo(105, 0);
    expect(steps).toMatchObject({ dnsMs: 10, connectMs: 30, tlsMs: 20, sendMs: 1, waitMs: 200 });
    expect(steps?.receiveMs).toBeCloseTo(154, 0);
  });

  it("explains why a request failed", () => {
    const failure = failedSignal(
      {
        requestId: ID,
        timestamp: 11,
        type: "Fetch",
        errorText: "net::ERR_FAILED",
        corsErrorStatus: { corsError: "MissingAllowOriginHeader", failedParameter: "" },
      },
      42,
    );
    expect(entriesOf(track([request, failure]))).toMatchObject([
      { state: "failed", error: "net::ERR_FAILED (MissingAllowOriginHeader)" },
    ]);
  });

  it("ignores requests that never reach the network", () => {
    expect(sent("data:text/plain,hi", 1)).toBeNull();
    expect(sent("blob:https://a.test/1", 1)).toBeNull();
  });

  it("ignores a response whose request started before the session", () => {
    expect(entriesOf(track([received(), finished(11)]))).toEqual([]);
  });
});

describe("redirects", () => {
  const redirectTo = (url: string, at: number, redirectHasExtraInfo: boolean, status = 302) =>
    sent(url, at, {}, { redirectHasExtraInfo, redirectResponse: response({ status }) });

  it("creates an entry for each hop with its own headers", () => {
    const entries = entriesOf(
      track([
        sent("https://a.test/1", 10),
        redirectTo("https://a.test/2", 11, false, 307),
        sentHeaders({ Hop: "second" }),
        redirectTo("https://a.test/3", 12, true),
        sentHeaders({ Hop: "third" }),
        received(),
        finished(13),
      ]),
    );
    expect(entries).toMatchObject([
      {
        hop: 0,
        state: "finished",
        request: { headers: [{ name: "Accept" }] },
        response: { status: 307 },
      },
      {
        hop: 1,
        state: "finished",
        request: { headers: [{ value: "second" }] },
        response: { status: 302 },
      },
      {
        hop: 2,
        state: "finished",
        request: { headers: [{ value: "third" }] },
        response: { status: 200 },
      },
    ]);
    expect(new Set(entries.map(({ id }) => id)).size).toBe(3);
    expect(entries[0]?.response).not.toHaveProperty("body");
  });

  it("continues from a hop saved before the worker restarted", () => {
    const [saved] = entriesOf(track([sent("https://a.test/1", 10)]));
    if (!saved) throw new Error("No entry");
    const tracked = track(
      [redirectTo("https://a.test/2", 11, true), sentHeaders({ Hop: "second" }), received()],
      restoredRequest({ ...saved, seq: 4 }),
    );
    expect(entriesOf(tracked)).toMatchObject([
      { id: saved.id, seq: 4, state: "finished", request: { headers: [{ name: "Accept" }] } },
      { hop: 1, request: { headers: [{ value: "second" }] } },
    ]);
  });
});

describe("bodies", () => {
  const post = (type: string, postDataEntries: { bytes?: string }[]) =>
    sent("https://a.test/", 10, {
      method: "POST",
      headers: { "Content-Type": type },
      hasPostData: true,
      postDataEntries,
    });

  it("keeps the text sent with the request", () => {
    expect(post("application/json", [{ bytes: base64('{"name":"Ñu"}') }])).toMatchObject({
      bodyIsSeparate: false,
      request: { body: { kind: "text", text: '{"name":"Ñu"}' } },
    });
  });

  it("asks for a body that Chrome leaves out", () => {
    expect(post("multipart/form-data; boundary=x", [{ bytes: "" }, {}])).toMatchObject({
      bodyIsSeparate: true,
      request: { body: { kind: "omitted", reason: "unavailable" } },
    });
  });

  it.each([
    ["too-large", "text/plain", "x".repeat(MAX_BODY_BYTES + 1)],
    ["binary", "image/png", "x"],
    ["binary", "", "\0\u0001"],
  ])("omits a %s body", (reason, mimeType, content) => {
    expect(capturedBody({ content, base64Encoded: false }, mimeType)).toEqual({
      kind: "omitted",
      mimeType,
      reason,
    });
  });

  it("counts bytes, not characters", () => {
    const text = "ñ".repeat(MAX_BODY_BYTES / 2);
    const body = (content: string) => capturedBody({ content, base64Encoded: false }, "text/plain");
    expect(body(text).kind).toBe("text");
    expect(body(`${text}x`).kind).toBe("omitted");
  });

  it("does not pass off broken text as text", () => {
    const content = Buffer.from([0xff, 0xfe]).toString("base64");
    const read = (mimeType: string) => capturedBody({ content, base64Encoded: true }, mimeType);
    expect(read("text/plain")).toMatchObject({ kind: "omitted", reason: "binary" });
    expect(read("multipart/form-data; boundary=x").kind).toBe("text");
  });

  const bodyAfter = (encodedBytes: number, ...args: Parameters<typeof received>) =>
    entriesOf(
      track([sent("https://a.test/", 10), received(...args), finished(11, encodedBytes)]),
    )[0]?.response?.body;

  it("only expects text from fetch and XHR", () => {
    const reason = (...args: Parameters<typeof received>) => bodyAfter(10, ...args);
    expect(reason()).toMatchObject({ reason: "unavailable" });
    expect(reason(true, { mimeType: "image/png" })).toMatchObject({ reason: "binary" });
    expect(reason(true, { mimeType: "text/event-stream" })).toMatchObject({
      reason: "not-recorded",
    });
    expect(reason(true, { mimeType: "text/html" }, "Document")).toMatchObject({
      reason: "not-recorded",
    });
    expect(reason(true, { status: 204 })).toBeUndefined();
  });

  it("does not ask for a response that is already known to be too large", () => {
    expect(bodyAfter(MAX_BODY_BYTES + 1)).toMatchObject({ reason: "too-large" });
  });
});

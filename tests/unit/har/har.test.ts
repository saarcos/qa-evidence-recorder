import { describe, expect, it } from "vitest";
import { createHar } from "@/core/har/har";
import type { NetworkEntry } from "@/core/model/network";

const CREATOR = { name: "QA Evidence Recorder", version: "0.1.0" };

const UNANSWERED: NetworkEntry = {
  id: "entry",
  sessionId: "session",
  seq: 1,
  requestId: "request",
  hop: 0,
  state: "pending",
  startedAt: Date.UTC(2026, 11, 22, 14, 30),
  resourceType: "Fetch",
  request: { method: "GET", url: "https://a.test/", headers: [] },
};

function entry(changes: Partial<NetworkEntry> = {}): NetworkEntry {
  return {
    ...UNANSWERED,
    state: "finished",
    durationMs: 100,
    response: { status: 200, statusText: "OK", headers: [] },
    ...changes,
  };
}

function convert(changes?: Partial<NetworkEntry>) {
  const [converted] = createHar([entry(changes)], CREATOR).log.entries;
  if (!converted) throw new Error("The entry was not converted");
  return converted;
}

const responseWith = (headers: Record<string, string>) => ({
  status: 200,
  statusText: "OK",
  headers: Object.entries(headers).map(([name, value]) => ({ name, value })),
});

describe("log", () => {
  it("identifies the format and the creator", () => {
    expect(createHar([], CREATOR)).toEqual({
      log: { version: "1.2", creator: CREATOR, pages: [], entries: [] },
    });
  });

  it("keeps the order and every redirect", () => {
    const urls = ["https://a.test/1", "https://a.test/2"];
    const { log } = createHar(
      urls.map((url, hop) => entry({ hop, request: { method: "GET", url, headers: [] } })),
      CREATOR,
    );
    expect(log.entries.map(({ request }) => request.url)).toEqual(urls);
  });
});

describe("request", () => {
  it("includes query, cookies and body", () => {
    const { request } = convert({
      request: {
        method: "POST",
        url: "https://a.test/?q=a%20b&token=[REDACTED:t1]#part?no=1",
        headers: [{ name: "Cookie", value: "sid=[REDACTED:t2]; theme=dark=1" }],
        body: { kind: "text", mimeType: "application/json", text: '{"a":"ñ"}', truncated: false },
      },
    });
    expect(request).toMatchObject({
      queryString: [
        { name: "q", value: "a b" },
        { name: "token", value: "[REDACTED:t1]" },
      ],
      cookies: [
        { name: "sid", value: "[REDACTED:t2]" },
        { name: "theme", value: "dark=1" },
      ],
      postData: { mimeType: "application/json", text: '{"a":"ñ"}' },
      bodySize: 10,
    });
  });

  it("has no body data when nothing was sent", () => {
    expect(convert().request).not.toHaveProperty("postData");
    expect(convert().request.bodySize).toBe(0);
  });
});

describe("response", () => {
  it("reads cookie attributes and ignores an invalid date", () => {
    const { response } = convert({
      response: responseWith({
        "Set-Cookie":
          "sid=[REDACTED:t1]; Path=/; Domain=a.test; HttpOnly; Secure; SameSite=Lax; Expires=Thu, 01 Jan 2026 00:00:00 GMT\nb=2; Expires=never",
      }),
    });
    expect(response.cookies).toEqual([
      {
        name: "sid",
        value: "[REDACTED:t1]",
        path: "/",
        domain: "a.test",
        httpOnly: true,
        secure: true,
        sameSite: "Lax",
        expires: "2026-01-01T00:00:00.000Z",
      },
      { name: "b", value: "2" },
    ]);
  });

  it("exposes the redirect target", () => {
    expect(convert({ response: responseWith({ location: "/next" }) }).response.redirectURL).toBe(
      "/next",
    );
  });

  it("says why a body is missing", () => {
    const { response } = convert({
      response: {
        ...responseWith({}),
        body: { kind: "omitted", mimeType: "image/png", reason: "binary" },
      },
    });
    expect(response.content).toEqual({
      size: 0,
      mimeType: "image/png",
      comment: "Body omitted: it is not text",
    });
  });
});

describe("timing and state", () => {
  it("adds up the phases without counting TLS twice", () => {
    const { time, timings } = convert({
      timing: {
        blockedMs: 5,
        connectMs: 30,
        tlsMs: 20,
        sendMs: 1,
        waitMs: 50,
        receiveMs: 14,
      },
    });
    expect(timings).toEqual({
      blocked: 5,
      dns: -1,
      connect: 30,
      ssl: 20,
      send: 1,
      wait: 50,
      receive: 14,
    });
    expect(time).toBe(100);
  });

  it("uses the total duration when Chrome gave no phases", () => {
    expect(convert()).toMatchObject({ time: 100, timings: { wait: 100 } });
  });

  it("marks failed and pending requests", () => {
    const [failed, pending] = createHar(
      [{ ...UNANSWERED, state: "failed", error: "net::ERR_FAILED" }, UNANSWERED],
      CREATOR,
    ).log.entries;
    expect(failed).toMatchObject({ response: { status: 0, _error: "net::ERR_FAILED" } });
    expect(pending).toMatchObject({
      time: 0,
      response: { status: 0 },
      comment: "The request had not finished when the recording stopped",
    });
  });
});

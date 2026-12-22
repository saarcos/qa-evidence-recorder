import { describe, expect, it } from "vitest";
import type { CapturedBody, Header, NetworkEntry } from "../../../src/core/model/network";
import { redactNetworkEntry } from "../../../src/core/redaction/redact";
import { restorableTokens, restoreNetworkEntry } from "../../../src/core/redaction/restore";

const JWT = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl";
const BASIC = btoa("tester:hunter2-basic");

interface Parts {
  url?: string;
  headers?: Header[];
  body?: CapturedBody;
}

function entryWith({ url = "https://shop.test/", headers = [], body }: Parts): NetworkEntry {
  return {
    id: "entry",
    sessionId: "session",
    seq: 1,
    requestId: "request",
    hop: 0,
    state: "finished",
    startedAt: 0,
    resourceType: "Fetch",
    request: { method: "POST", url, headers, ...(body && { body }) },
  };
}

function body(text: string, mimeType = "application/json"): CapturedBody {
  return { kind: "text", mimeType, text, truncated: false };
}

function counterIds() {
  let next = 0;
  return () => `t${String((next += 1))}`;
}

function redact(entry: NetworkEntry, extraKeys: string[] = []) {
  const { data, newTokens } = redactNetworkEntry(entry, { createId: counterIds(), extraKeys });
  return { entry: data.value, newTokens };
}

function bodyAfter(text: string, mimeType?: string): string {
  const { entry } = redact(entryWith({ body: body(text, mimeType) }));
  return entry.request.body?.kind === "text" ? entry.request.body.text : "";
}

const urlAfter = (url: string) => redact(entryWith({ url })).entry.request.url;
const headerAfter = (name: string, value: string) =>
  redact(entryWith({ headers: [{ name, value }] })).entry.request.headers[0]?.value;

describe("headers", () => {
  it.each([
    ["Authorization", "Bearer abc123def", "Bearer [REDACTED:t1]"],
    ["Authorization", `Basic ${BASIC}`, "Basic [REDACTED]"],
    ["Proxy-Authorization", `basic ${BASIC}`, "basic [REDACTED]"],
    ["authorization", "raw-credential", "[REDACTED:t1]"],
    ["X-Api-Key", "k1", "[REDACTED:t1]"],
    ["Cookie", "sid=one; theme=dark", "sid=[REDACTED:t1]; theme=[REDACTED:t2]"],
    ["Set-Cookie", "sid=one; Path=/; HttpOnly", "sid=[REDACTED:t1]; Path=/; HttpOnly"],
    ["set-cookie", "a=1; Path=/\nb=2; Secure", "a=[REDACTED:t1]; Path=/\nb=[REDACTED:t2]; Secure"],
    ["Referer", "https://a.test/?access_token=x", "https://a.test/?access_token=[REDACTED:t1]"],
    ["Location", "/callback#id_token=x&state=1", "/callback#id_token=[REDACTED:t1]&state=1"],
    ["Content-Type", "application/json", "application/json"],
  ])("%s: %s", (name, value, expected) => {
    expect(headerAfter(name, value)).toBe(expected);
  });
});

describe("urls", () => {
  it.each([
    ["https://a.test/orders/8841?page=2", "https://a.test/orders/8841?page=2"],
    ["https://a.test/?token=x&page=2", "https://a.test/?token=[REDACTED:t1]&page=2"],
    ["https://a.test/?access%5Ftoken=x", "https://a.test/?access%5Ftoken=[REDACTED:t1]"],
    ["https://a.test/?password=x", "https://a.test/?password=[REDACTED]"],
    ["https://user:hunter2@a.test/", "https://user:[REDACTED]@a.test/"],
    ["https://a.test/#/reset?token=x", "https://a.test/#/reset?token=[REDACTED:t1]"],
    [`https://a.test/verify/${JWT}`, "https://a.test/verify/[REDACTED:t1]"],
    [
      "https://a.test/?next=https%3A%2F%2Fb.test%2F%3Ftoken%3Dx",
      "https://a.test/?next=[REDACTED:t1]",
    ],
    ["https://a.test/login;jsessionid=x?a=1", "https://a.test/login;jsessionid=[REDACTED:t1]?a=1"],
    [
      "https://a.test/?u=https%253A%252F%252Fb%252F%253Fpassword%253Dx",
      "https://a.test/?u=[REDACTED]",
    ],
    ["https://a.test/?data=%7B%22password%22%3A%22x%22%7D", "https://a.test/?data=[REDACTED]"],
  ])("%s", (url, expected) => {
    expect(urlAfter(url)).toBe(expected);
  });
});

describe("bodies", () => {
  it.each([
    ['{ "user": "ana", "password": "x" }', '{ "user": "ana", "password": "[REDACTED]" }'],
    ['{"a":[{"b":{"accessToken":"x"}}]}', '{"a":[{"b":{"accessToken":"[REDACTED:t1]"}}]}'],
    ['{"pass\\u0077ord":"x"}', '{"pass\\u0077ord":"[REDACTED]"}'],
    ['{"password":"a\\"b"}', '{"password":"[REDACTED]"}'],
    ['{"pin":1234,"amount":10}', '{"pin":"[REDACTED]","amount":10}'],
    ['{"password":{"value":"x","token":"y"},"ok":1}', '{"password":"[REDACTED]","ok":1}'],
    ['{"token":{"value":"x","ttl":60}}', '{"token":{"value":"[REDACTED:t1]","ttl":60}}'],
    ['[{"name":"password","value":"x"}]', '[{"name":"password","value":"[REDACTED]"}]'],
    ['[{"value":"x","name":"password"}]', '[{"value":"[REDACTED]","name":"password"}]'],
    ['{"token":null,"session":true}', '{"token":null,"session":true}'],
    [`{"note":"use ${JWT}"}`, '{"note":"use [REDACTED:t1]"}'],
    ['{"raw":"{\\"password\\":\\"x\\"}"}', '{"raw":"{\\"password\\":\\"[REDACTED]\\"}"}'],
    ['{"token_type":"Bearer"}', '{"token_type":"Bearer"}'],
  ])("json %s", (text, expected) => {
    expect(bodyAfter(text)).toBe(expected);
  });

  it.each([
    ['{"user":"ana","password":"hunter2","no', "hunter2"],
    ['{"password":"hunter2', "hunter2"],
    ['{"password":"hun\\"ter2","x":', "ter2"],
    [')]}\',\n{"password":"hunter2"}', "hunter2"],
    ["{'password': 'hunter2'}", "hunter2"],
    ["{password: hunter2}", "hunter2"],
    ['{password: {value: "hunter2"}, a:', "hunter2"],
    ['{"access_token":"abc","no', "abc"],
    ["<login><password>hunter2</password></login>", "hunter2"],
    ["message: password: hunter2", "hunter2"],
    ['<input type="hidden" name="password" value="hunter2">', "hunter2"],
    ["<meta content='abc' name='csrf-token'>", "abc"],
    ['data: {"token":"abc"}\n\ndata: {"password":"hunter2"}\n', "hunter2"],
  ])("invalid json %s", (text, leaked) => {
    expect(bodyAfter(text)).not.toContain(leaked);
  });

  it("redacts url encoded forms", () => {
    expect(
      bodyAfter("user=ana&password=a%26b&csrf_token=x", "application/x-www-form-urlencoded"),
    ).toBe("user=ana&password=[REDACTED]&csrf_token=[REDACTED:t1]");
  });

  it("redacts multipart forms", () => {
    const form = (value: string) =>
      `--b\r\nContent-Disposition: form-data; name="user"\r\n\r\nana\r\n--b\r\nContent-Disposition: form-data; name="password"\r\n\r\n${value}\r\n--b--\r\n`;
    expect(bodyAfter(form("hunter2"), "multipart/form-data; boundary=b")).toBe(form("[REDACTED]"));
  });
});

describe("tokens", () => {
  it("reuses one id for the same value", () => {
    const { entry, newTokens } = redact(
      entryWith({
        headers: [{ name: "Authorization", value: "Bearer same-token" }],
        body: body('{"token":"same-token"}'),
      }),
    );
    expect(newTokens).toEqual([{ id: "t1", value: "same-token" }]);
    expect(JSON.stringify(entry)).not.toContain("same-token");
  });

  it("reuses ids already known to the session", () => {
    const { data, newTokens } = redactNetworkEntry(
      entryWith({ url: "https://a.test/?token=known" }),
      { createId: counterIds(), knownTokens: new Map([["known", "old"]]) },
    );
    expect(data.value.request.url).toBe("https://a.test/?token=[REDACTED:old]");
    expect(newTokens).toEqual([]);
  });

  it("never offers permanent values as recoverable", () => {
    const { newTokens } = redact(
      entryWith({
        url: "https://u:hunter2@a.test/?password=hunter2",
        headers: [{ name: "Authorization", value: `Basic ${BASIC}` }],
        body: body('{"password":{"token":"hunter2"},"cookie":"password=hunter2"}'),
      }),
    );
    expect(JSON.stringify(newTokens)).not.toMatch(/hunter2/);
    expect(JSON.stringify(newTokens)).not.toContain(BASIC);
  });
});

const LOGIN = entryWith({
  url: "https://a.test/login?session=8f&next=%2Fhome%3Ftoken%3Dq",
  headers: [
    { name: "Authorization", value: `Bearer ${JWT}` },
    { name: "Cookie", value: "sid=abc; theme=dark" },
    { name: "Accept", value: "*/*" },
  ],
  body: body('{\n  "token" : "a\\/b\\u00e9",\n  "session": 12345678901234567890,\n  "n": 1.0\n}'),
});

describe("whole entries", () => {
  it("gives the same result when applied twice", () => {
    const once = redact(LOGIN).entry;
    const twice = redact(once);
    expect(twice.entry).toEqual(once);
    expect(twice.newTokens).toEqual([]);
  });

  it("restores the exact original request", () => {
    const { entry, newTokens } = redact(LOGIN);
    expect(entry).not.toEqual(LOGIN);
    const tokens = new Map(newTokens.map(({ id, value }) => [id, value]));
    expect(restoreNetworkEntry(entry, tokens)).toEqual({ entry: LOGIN, missingTokenIds: [] });
  });

  it("reports tokens that are no longer available", () => {
    const { entry } = redact(entryWith({ url: "https://a.test/?token=x" }));
    expect(restoreNetworkEntry(entry, new Map())).toEqual({ entry, missingTokenIds: ["t1"] });
  });

  it("applies a key added later, even over a token", () => {
    const once = redact(entryWith({ url: "https://a.test/?token=x&dni=9" })).entry;
    expect(redact(once, ["dni", "token"]).entry.request.url).toBe(
      "https://a.test/?token=[REDACTED]&dni=[REDACTED]",
    );
  });

  it("never keeps a password hidden inside an encoded cookie", () => {
    const { entry, newTokens } = redact(
      entryWith({
        headers: [{ name: "Cookie", value: "prefs=%7B%22password%22%3A%22hunter2%22%7D; a=x%2By" }],
      }),
    );
    expect(entry.request.headers[0]?.value).toBe("prefs=[REDACTED]; a=[REDACTED:t1]");
    expect(newTokens).toEqual([{ id: "t1", value: "x%2By" }]);
  });

  it("does not restore a token that a key added later makes permanent", () => {
    const { entry, newTokens } = redact(
      entryWith({ headers: [{ name: "Cookie", value: "a=%7B%22dni%22%3A%22900%22%7D; b=2" }] }),
    );
    const tokens = restorableTokens(newTokens, ["dni"]);
    expect(restoreNetworkEntry(entry, tokens)).toMatchObject({
      entry: { request: { headers: [{ value: "a=[REDACTED]; b=2" }] } },
      missingTokenIds: [],
    });
  });

  it("survives deeply nested input", () => {
    expect(urlAfter(`${"https://a.test/?u=".repeat(3_000)}?password=hunter2`)).not.toContain(
      "hunter2",
    );
    expect(bodyAfter(`${"[".repeat(100_000)}${"]".repeat(100_000)}`)).toHaveLength(200_000);
  });

  it("handles a large body quickly", () => {
    const rows = Array.from({ length: 12_000 }, (_, id) => ({
      id,
      name: `Row ${String(id)}`,
      token: `tok-${String(id)}`,
      note: "a b c",
    }));
    const started = performance.now();
    bodyAfter(JSON.stringify(rows));
    bodyAfter("x".repeat(1_000_000));
    bodyAfter(`{${"a:".repeat(400_000)}`);
    expect(performance.now() - started).toBeLessThan(3_000);
  });
});

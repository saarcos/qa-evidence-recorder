import type Protocol from "devtools-protocol";
import { describe, expect, it } from "vitest";
import { consoleCallDraft, exceptionDraft, logEntryDraft } from "@/core/normalize/console";
import { redactEvent } from "@/core/redaction/redact";

type RemoteObject = Protocol.Runtime.RemoteObject;
type ConsoleCall = Protocol.Runtime.ConsoleAPICalledEvent;

const string = (value: string): RemoteObject => ({ type: "string", value });
const number = (value: number): RemoteObject => ({
  type: "number",
  value,
  description: String(value),
});

const object = (
  preview: Partial<Protocol.Runtime.ObjectPreview>,
  description = "Object",
): RemoteObject => ({
  type: "object",
  description,
  preview: { type: "object", description, overflow: false, properties: [], ...preview },
});

const call = (type: ConsoleCall["type"], ...args: RemoteObject[]): ConsoleCall => ({
  type,
  args,
  executionContextId: 1,
  timestamp: 1_000.5,
  stackTrace: {
    callFrames: [
      {
        functionName: "pay",
        scriptId: "1",
        url: "https://a.test/shop.js",
        lineNumber: 9,
        columnNumber: 4,
      },
    ],
  },
});

const textOf = (...args: RemoteObject[]) => consoleCallDraft(call("log", ...args))?.text;

describe("arguments", () => {
  it.each<[string, RemoteObject[]]>([
    ["Signed in 3", [string("Signed in"), number(3)]],
    ["undefined null", [{ type: "undefined" }, { type: "object", subtype: "null", value: null }]],
    [
      "NaN 10n",
      [
        { type: "number", unserializableValue: "NaN" },
        { type: "bigint", unserializableValue: "10n" },
      ],
    ],
    ["ƒ pay", [{ type: "function", description: "async function pay() { return 1 }" }]],
    ["100%%", [string("100%%")]],
    ["", []],
  ])("writes %s", (expected, args) => {
    expect(textOf(...args)).toBe(expected);
  });

  it("shows the content of objects", () => {
    const text = textOf(
      object({
        overflow: true,
        properties: [
          { name: "id", type: "number", value: "3" },
          { name: "full-name", type: "string", value: 'a "lamp"' },
          { name: "price", type: "object", value: "Object" },
          { name: "tags", type: "object", subtype: "array", value: "Array(2)" },
        ],
      }),
    );
    expect(text).toBe('{id: 3, "full-name": "a \\"lamp\\"", price: {…}, tags: Array(2), …}');
  });

  it("shows the content of arrays, maps and class instances", () => {
    expect(
      textOf(
        object(
          { subtype: "array", properties: [{ name: "0", type: "string", value: "a" }] },
          "Array(1)",
        ),
      ),
    ).toBe('["a"]');
    expect(
      textOf(
        object(
          {
            subtype: "map",
            entries: [
              {
                key: { type: "string", description: "a", overflow: false, properties: [] },
                value: { type: "number", description: "1", overflow: false, properties: [] },
              },
            ],
          },
          "Map(1)",
        ),
      ),
    ).toBe('Map(1) {"a" => 1}');
    expect(
      textOf(object({ properties: [{ name: "total", type: "number", value: "9" }] }, "Cart")),
    ).toBe("Cart {total: 9}");
  });

  it("applies format specifiers", () => {
    expect(
      textOf(string("%cPaid %d of %s, 100%%"), string("color: red"), number(2.7), string("three")),
    ).toBe("Paid 2 of three, 100%");
    expect(textOf(string("%s and %s"), string("one"))).toBe("one and %s");
  });

  it.each([
    [[string("password"), string("my secret")]],
    [[string("password:"), string("my secret")]],
    [[object({ properties: [{ name: "password", type: "string", value: "my secret" }] })]],
  ])("leaves a password where it can be redacted", (args) => {
    const draft = consoleCallDraft(call("log", ...args));
    if (!draft) throw new Error("No draft");
    const { data } = redactEvent(
      { ...draft, id: "1", sessionId: "a", seq: 1 },
      { createId: () => "id" },
    );
    expect(JSON.stringify(data.value)).toContain("[REDACTED]");
    expect(JSON.stringify(data.value)).not.toContain("secret");
  });
});

describe("console calls", () => {
  it("keeps the time and adds the stack only to problems", () => {
    expect(consoleCallDraft(call("log", string("a")))).toEqual({
      type: "console",
      at: 1_000.5,
      level: "log",
      text: "a",
    });
    expect(consoleCallDraft(call("error", string("a")))).toMatchObject({
      level: "error",
      stack: "    at pay (https://a.test/shop.js:10:5)",
    });
  });

  it("explains assertions and skips calls without content", () => {
    expect(consoleCallDraft(call("assert", string("total")))).toMatchObject({
      level: "error",
      text: "Assertion failed: total",
    });
    expect(consoleCallDraft(call("clear"))).toBeNull();
  });
});

describe("exceptions", () => {
  const thrown = (text: string, exception?: RemoteObject) =>
    exceptionDraft({
      timestamp: 2_000,
      exceptionDetails: {
        exceptionId: 1,
        text,
        lineNumber: 9,
        columnNumber: 4,
        url: "https://a.test/shop.js",
        ...(exception && { exception }),
      },
    });

  it("separates the message from the stack", () => {
    expect(
      thrown("Uncaught", {
        type: "object",
        subtype: "error",
        description: "TypeError: no receipt\n    at pay (https://a.test/shop.js:10:5)",
      }),
    ).toEqual({
      type: "console",
      at: 2_000,
      level: "error",
      text: "Uncaught TypeError: no receipt",
      stack: "    at pay (https://a.test/shop.js:10:5)",
    });
  });

  it("describes a rejection without an error", () => {
    expect(thrown("Uncaught (in promise)", string("timeout"))).toMatchObject({
      text: "Uncaught (in promise) timeout",
      stack: "    at https://a.test/shop.js:10:5",
    });
  });
});

it("adds the address to browser messages", () => {
  expect(
    logEntryDraft({
      entry: {
        source: "network",
        level: "error",
        text: "Failed to load resource: the server responded with a status of 500",
        timestamp: 3_000,
        url: "https://a.test/api/orders",
      },
    }),
  ).toEqual({
    type: "console",
    at: 3_000,
    level: "error",
    text: "Failed to load resource: the server responded with a status of 500 https://a.test/api/orders",
  });
});

import { describe, expect, expectTypeOf, it } from "vitest";
import { HIDDEN_VALUE, type SessionEvent } from "../../../src/core/model/events";
import { MAX_RESULT_LENGTH } from "../../../src/core/model/script";
import { redactBug, redactEvent, type Redacted } from "../../../src/core/redaction/redact";

const base = { id: "event", sessionId: "session", seq: 1, at: 0 };
const options = { createId: () => "t1" };
const clean = (event: SessionEvent) => redactEvent(event, options).data.value;

const consoleText = (text: string) => {
  const event = clean({ ...base, type: "console", level: "log", text });
  return event.type === "console" ? event.text : "";
};

describe("console text", () => {
  it.each([
    ["Signed in with Bearer abc123def456", "Signed in with Bearer [REDACTED:t1]"],
    ["{user: 'ana', password: 'x'}", "{user: 'ana', password: '[REDACTED]'}"],
    ["token=abc123def", "token=[REDACTED:t1]"],
    ["GET https://a.test/?token=x failed", "GET https://a.test/?token=[REDACTED:t1] failed"],
    ["Invalid token: expired", "Invalid token: expired"],
    ["Session: started", "Session: started"],
    ["Basic information about bearer documents", "Basic information about bearer documents"],
    [
      "TypeError: Cannot read properties of undefined (reading 'id')",
      "TypeError: Cannot read properties of undefined (reading 'id')",
    ],
    ["password: undefined", "password: undefined"],
  ])("%s", (text, expected) => {
    expect(consoleText(text)).toBe(expected);
  });
});

describe("other evidence", () => {
  it("hides a step value when its label is sensitive", () => {
    const step = {
      ...base,
      type: "step",
      action: "fill",
      element: "field",
      selector: "#p",
      url: "/",
    } as const;
    expect(clean({ ...step, label: "Contraseña", value: "x" })).toMatchObject({
      value: "[REDACTED]",
    });
    expect(clean({ ...step, label: "City", value: "Quito" })).toMatchObject({ value: "Quito" });
    expect(clean({ ...step, label: "Password", value: HIDDEN_VALUE })).toMatchObject({
      value: HIDDEN_VALUE,
    });
  });

  it("redacts scripts and their results", () => {
    const script = clean({
      ...base,
      type: "script",
      origin: "panel",
      url: "https://a.test/?token=x",
      code: 'localStorage.setItem("token", "abc123def"); const password = "hunter2";',
      result: '{"password":"hunter2"}',
    });
    expect(script).toMatchObject({
      url: "https://a.test/?token=[REDACTED:t1]",
      code: 'localStorage.setItem("token", "[REDACTED:t1]"); const password = "[REDACTED]";',
      result: '{"password":"[REDACTED]"}',
    });
  });

  it("cuts a long result only after redacting it", () => {
    const script = clean({
      ...base,
      type: "script",
      origin: "panel",
      url: "/",
      code: "read()",
      result: `${"x ".repeat(MAX_RESULT_LENGTH / 2 - 4)}token=abc123def456ghi789`,
    });
    const result = script.type === "script" ? (script.result ?? "") : "";
    expect(result).toHaveLength(MAX_RESULT_LENGTH + 1);
    expect(result).not.toContain("abc123");
    expect(clean(script)).toEqual(script);
  });

  it("redacts what the tester writes in a bug", () => {
    const { data } = redactBug(
      {
        id: "bug",
        sessionId: "session",
        status: "ready",
        markedAt: 0,
        url: "https://a.test/#access_token=x",
        title: "Login fails",
        actual: "password=hunter2 is rejected",
        severity: "high",
        capture: "taken",
        screenshotIds: [],
        scriptIds: [],
      },
      options,
    );
    expect(data.value).toMatchObject({
      url: "https://a.test/#access_token=[REDACTED:t1]",
      title: "Login fails",
      actual: "password=[REDACTED] is rejected",
    });
  });
});

describe("redacted type", () => {
  it("cannot be built by hand", () => {
    const redacted = redactEvent({ ...base, type: "gap", reason: "tab-closed" }, options).data;
    expectTypeOf(redacted).toExtend<Redacted<SessionEvent>>();
    expectTypeOf<{ value: SessionEvent }>().not.toExtend<Redacted<SessionEvent>>();
    expectTypeOf<{ value: SessionEvent; sealed: true }>().not.toExtend<Redacted<SessionEvent>>();
  });
});

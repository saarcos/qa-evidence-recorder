import { beforeEach, describe, expect, it } from "vitest";
import type { ScriptOutcome } from "@/core/model/script";
import { setup } from "./setup";

const TAB = 7;
const source = { code: "expireCard()", name: "expire" };

let recorder: ReturnType<typeof setup>;
let id: string;
let startedAt: number;

beforeEach(async () => {
  recorder = setup();
  const started = await recorder.controller.start(TAB);
  if (!started.ok) throw new Error("The session did not start");
  ({ id, startedAt } = started.session);
});

const scripts = () => recorder.store.scripts(id);
const bugs = () => recorder.store.bugs(id);

describe("running a script", () => {
  it("saves the code, the page, the duration and the result", async () => {
    expect(await recorder.controller.runScript(source)).toEqual({ ok: true });
    expect(recorder.connection.runScript).toHaveBeenCalledWith(TAB, source.code);
    const [saved] = await scripts();
    expect(saved).toMatchObject({
      ...source,
      origin: "panel",
      result: "1",
      url: "https://a.test/cart",
    });
    expect(saved?.durationMs).toBeGreaterThan(0);
  });

  it("saves a script that failed, and redacts it", async () => {
    recorder.connection.runScript.mockResolvedValueOnce({ error: "Error: password=hunter2" });
    await recorder.controller.runScript({ code: 'login({ password: "hunter2" })' });
    const saved = JSON.stringify(await scripts());
    expect(saved).toContain("Error: password=[REDACTED]");
    expect(saved).not.toContain("hunter2");
  });

  it("needs a tab that is being recorded", async () => {
    recorder.connection.runScript.mockRejectedValueOnce(new Error("Debugger is not attached"));
    expect(await recorder.controller.runScript(source)).toEqual({
      ok: false,
      error: { type: "script-failed", message: "Debugger is not attached" },
    });
    await recorder.controller.stop();
    expect(await recorder.controller.runScript(source)).toEqual({
      ok: false,
      error: { type: "not-recording" },
    });
    expect(await scripts()).toEqual([]);
  });

  it("does not hold back a bug or the stop while it runs", async () => {
    const pending = Promise.withResolvers<ScriptOutcome>();
    recorder.connection.runScript.mockReturnValueOnce(pending.promise);
    const running = recorder.controller.runScript(source);
    await expect.poll(() => recorder.connection.runScript.mock.calls.length).toBe(1);
    expect(await recorder.controller.markBug()).toEqual({ ok: true });
    expect((await recorder.controller.stop()).ok).toBe(true);
    pending.resolve({ result: "done" });
    expect(await running).toEqual({ ok: true });
    const [script] = await scripts();
    expect(await bugs()).toMatchObject([{ scriptIds: [script?.id] }]);
  });
});

describe("the scripts of a bug", () => {
  it("are the ones run before marking it, and can be removed", async () => {
    await recorder.controller.runScript(source);
    await recorder.controller.markBug();
    await recorder.controller.runScript({ code: "after()" });
    const [before] = await scripts();
    const [bug] = await bugs();
    const link = (linked: boolean) =>
      recorder.controller.linkScript(id, bug?.id ?? "", before?.id ?? "", linked);
    expect(bug?.scriptIds).toEqual([before?.id]);
    expect(await link(false)).toEqual({ ok: true });
    expect(await bugs()).toMatchObject([{ scriptIds: [] }]);
    await link(true);
    await link(true);
    expect(await bugs()).toMatchObject([{ scriptIds: [before?.id] }]);
    expect(await recorder.controller.linkScript(id, bug?.id ?? "", "missing", true)).toEqual({
      ok: false,
      error: { type: "script-missing" },
    });

    await recorder.controller.stop();
    expect(await recorder.controller.deleteScript(id, before?.id ?? "")).toEqual({ ok: true });
    expect(await bugs()).toMatchObject([{ scriptIds: [] }]);
    expect(await scripts()).toMatchObject([{ code: "after()" }]);
  });
});

describe("a script from DevTools", () => {
  it("joins the bugs marked after it, with the page of that moment", async () => {
    const at = startedAt + 1;
    await recorder.controller.capture({
      tabId: TAB,
      observation: {
        type: "event",
        draft: { type: "navigation", at, url: "https://a.test/old", spa: false },
      },
    });
    await recorder.controller.markBug();
    await recorder.controller.stop();
    expect(await recorder.controller.addScript(id, { code: "old()", at })).toEqual({ ok: true });
    const [saved] = await scripts();
    expect(saved).toMatchObject({ origin: "manual", at, url: "https://a.test/old" });
    expect(await bugs()).toMatchObject([{ scriptIds: [saved?.id] }]);
  });

  it("must be inside the session", async () => {
    await recorder.controller.stop();
    for (const at of [startedAt - 1, startedAt + 10_000]) {
      expect(await recorder.controller.addScript(id, { code: "x()", at })).toEqual({
        ok: false,
        error: { type: "script-outside-session" },
      });
    }
  });
});

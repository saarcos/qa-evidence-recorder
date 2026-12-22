import { describe, expect, it } from "vitest";
import { RestrictedPageError } from "@/application/ports";
import { consoleDraft, setup } from "./setup";

const TAB = 7;

async function recording() {
  const context = setup();
  const started = await context.controller.start(TAB);
  if (!started.ok) throw new Error(started.error.type);
  return { ...context, id: started.session.id };
}

describe("start and stop", () => {
  it("records and stops", async () => {
    const { connection, controller, id, store } = await recording();
    expect(await store.session(id)).toMatchObject({
      status: "recording",
      tabId: TAB,
    });
    expect(connection.connected.has(TAB)).toBe(true);
    await controller.stop();
    const stopped = await store.session(id);
    expect(stopped?.status).toBe("stopped");
    expect(stopped?.endedAt).toBeGreaterThan(stopped?.startedAt ?? Infinity);
    expect(connection.connected.has(TAB)).toBe(false);
    expect(await store.events(id)).toEqual([]);
  });

  it("allows only one session when start is pressed twice", async () => {
    const { controller, store } = setup();
    const [first, second] = await Promise.all([controller.start(1), controller.start(2)]);
    expect(first.ok).toBe(true);
    expect(second).toMatchObject({
      ok: false,
      error: { type: "session-active" },
    });
    expect(await store.sessions()).toHaveLength(1);
  });

  it("explains a failed connection and leaves no session", async () => {
    const { connection, controller, store } = setup();
    connection.connect.mockRejectedValueOnce(new Error("Blocked by policy"));
    expect(await controller.start(TAB)).toEqual({
      ok: false,
      error: {
        type: "connection-failed",
        message: "Blocked by policy",
      },
    });
    expect(await store.sessions()).toEqual([]);
    expect((await controller.start(TAB)).ok).toBe(true);
  });

  it("tells a protected page from other failures", async () => {
    const { connection, controller, store } = setup();
    connection.connect.mockRejectedValueOnce(new RestrictedPageError());
    expect(await controller.start(TAB)).toEqual({ ok: false, error: { type: "page-restricted" } });
    expect(await store.sessions()).toEqual([]);
  });

  it("rejects stop without a session", async () => {
    expect(await setup().controller.stop()).toMatchObject({
      ok: false,
      error: { type: "invalid-transition", from: "idle" },
    });
  });

  it("keeps saving events while a command waits", async () => {
    const { connection, controller, pipeline, store } = setup();
    const response = Promise.withResolvers<undefined>();
    connection.connect.mockReturnValueOnce(response.promise);
    const starting = controller.start(TAB);
    await pipeline.write("a", { drafts: [consoleDraft("saved")] });
    expect(await store.events("a")).toHaveLength(1);
    await expect.poll(() => connection.connect.mock.calls.length).toBe(1);
    response.resolve(undefined);
    expect((await starting).ok).toBe(true);
  });
});

describe("interruptions", () => {
  it("leaves a gap when the connection is lost", async () => {
    const { controller, id, store } = await recording();
    await controller.handleDisconnection({
      tabId: TAB,
      reason: "debugger-detached",
    });
    expect(await store.session(id)).toMatchObject({
      status: "interrupted",
      tabId: TAB,
    });
    expect(await store.events(id)).toMatchObject([{ type: "gap", reason: "debugger-detached" }]);
  });

  it("ignores other tabs and repeated notices", async () => {
    const { controller, id, store } = await recording();
    await controller.handleDisconnection({ tabId: 99, reason: "tab-closed" });
    expect((await store.session(id))?.status).toBe("recording");
    await controller.handleDisconnection({ tabId: TAB, reason: "tab-closed" });
    await controller.handleDisconnection({ tabId: TAB, reason: "tab-closed" });
    expect(await store.events(id)).toHaveLength(1);
  });

  it("continues the same session in another tab and closes the gap", async () => {
    const { controller, id, store } = await recording();
    await controller.handleDisconnection({ tabId: TAB, reason: "tab-closed" });
    expect((await store.session(id))?.tabId).toBeNull();
    expect(await controller.reconnect(8)).toMatchObject({
      ok: true,
      session: { id, tabId: 8 },
    });
    const [gap] = await store.events(id);
    expect(gap?.type === "gap" && gap.resumedAt).toBeGreaterThan(gap?.at ?? Infinity);
    expect(await store.events(id)).toHaveLength(1);
  });

  it("stays interrupted when reconnecting fails and can still be stopped", async () => {
    const { connection, controller, id, store } = await recording();
    await controller.handleDisconnection({ tabId: TAB, reason: "tab-closed" });
    connection.connect.mockRejectedValueOnce(new Error("No tab with given id"));
    expect((await controller.reconnect(TAB)).ok).toBe(false);
    expect((await store.session(id))?.status).toBe("interrupted");
    await controller.stop();
    expect((await store.session(id))?.status).toBe("stopped");
  });
});

describe("recovery after the worker restarts", () => {
  it("continues when the tab is still connected", async () => {
    const { id, pipeline, startWorker, store } = await recording();
    await pipeline.write(id, { drafts: [consoleDraft("before")] });
    const worker = startWorker();
    await worker.controller.recover();
    await worker.pipeline.write(id, { drafts: [consoleDraft("after")] });
    expect((await store.session(id))?.status).toBe("recording");
    expect(await store.events(id)).toMatchObject([{ text: "before" }, { text: "after" }]);
  });

  it("marks the session as interrupted when the connection is gone", async () => {
    const { connection, id, startWorker, store } = await recording();
    connection.connected.clear();
    await startWorker().controller.recover();
    expect((await store.session(id))?.status).toBe("interrupted");
    expect(await store.events(id)).toMatchObject([{ type: "gap", reason: "worker-restarted" }]);
  });

  it("discards a session that never finished starting", async () => {
    const { connection, controller, startWorker, store } = setup();
    connection.connect.mockImplementationOnce((tabId) => {
      connection.connected.add(tabId);
      return new Promise(() => undefined);
    });
    void controller.start(TAB);
    await expect.poll(() => connection.connected.has(TAB)).toBe(true);
    await startWorker().controller.recover();
    expect(await store.sessions()).toEqual([]);
    expect(connection.connected.has(TAB)).toBe(false);
  });
});

describe("capture", () => {
  const logged = (text: string, at: number, tabId = TAB) => ({
    tabId,
    observation: { type: "event" as const, draft: consoleDraft(text, at) },
  });

  it("keeps only what happens in the recorded tab after start", async () => {
    const { controller, id, store } = await recording();
    await Promise.all([
      controller.capture(logged("before start", 500)),
      controller.capture(logged("other tab", 5_000, 99)),
      controller.capture(logged("first", 5_000)),
      controller.capture(logged("second", 5_000)),
    ]);
    await controller.stop();
    await controller.capture(logged("after stop", 6_000));
    expect(await store.events(id)).toMatchObject([{ text: "first" }, { text: "second" }]);
  });

  it("does not repeat messages that Chrome sends again after reconnecting", async () => {
    const { connection, controller, id, store } = await recording();
    await controller.capture(logged("seen", 5_000));
    await controller.handleDisconnection({ tabId: TAB, reason: "debugger-detached" });
    connection.connect.mockImplementationOnce(() => {
      void controller.capture(logged("seen", 5_000));
      void controller.capture(logged("missed", 5_001));
      return Promise.resolve();
    });
    await controller.reconnect(TAB);
    await controller.capture(logged("new", 5_002));
    const texts = (await store.events(id)).flatMap((event) =>
      event.type === "console" ? [event.text] : [],
    );
    expect(texts).toEqual(["seen", "missed", "new"]);
  });

  it("completes a dialog when it is closed", async () => {
    const { controller, id, store } = await recording();
    const opened = controller.capture({
      tabId: TAB,
      observation: {
        type: "event",
        draft: {
          type: "dialog",
          at: 5_000,
          kind: "confirm",
          message: "Remove all items?",
          url: "https://a.test/",
        },
      },
    });
    const closed = controller.capture({
      tabId: TAB,
      observation: { type: "dialog-closed", accepted: false },
    });
    await Promise.all([opened, closed]);
    expect(await store.events(id)).toMatchObject([
      { seq: 1, message: "Remove all items?", accepted: false },
    ]);
  });
});

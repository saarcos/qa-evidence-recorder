import { describe, expect, it, vi } from "vitest";
import { createSessionClient, type ClientRuntime } from "@/platform/messaging/client";
import {
  announceSessionChange,
  serveRequests,
  type RequestHandlers,
  type ServerRuntime,
} from "@/platform/messaging/server";

type Listener = (
  message: unknown,
  sender: unknown,
  respond: (answer: unknown) => void,
) => boolean | undefined;

function fakeRuntime() {
  const listeners: Listener[] = [];
  const sendMessage = vi.fn(
    (message: unknown) =>
      new Promise<unknown>((resolve) => {
        const waiting = listeners.map((listener) => listener(message, {}, resolve));
        if (!waiting.includes(true)) resolve(undefined);
      }),
  );
  const onMessage = { addListener: (listener: Listener) => listeners.push(listener) };
  return { sendMessage, onMessage } as unknown as ClientRuntime &
    ServerRuntime & { sendMessage: typeof sendMessage };
}

function setup() {
  const runtime = fakeRuntime();
  const handlers = {
    sync: vi.fn<RequestHandlers["sync"]>(() => Promise.resolve()),
    start: vi.fn<RequestHandlers["start"]>(() => Promise.resolve({ ok: true })),
    reconnect: vi.fn<RequestHandlers["reconnect"]>(() => Promise.resolve({ ok: true })),
    stop: vi.fn<RequestHandlers["stop"]>(() => Promise.resolve({ ok: true })),
    setBuild: vi.fn<RequestHandlers["setBuild"]>(() => Promise.resolve({ ok: true })),
    markBug: vi.fn<RequestHandlers["markBug"]>(() => Promise.resolve({ ok: true })),
    takeScreenshot: vi.fn<RequestHandlers["takeScreenshot"]>(() => Promise.resolve({ ok: true })),
    saveBug: vi.fn<RequestHandlers["saveBug"]>(() => Promise.resolve({ ok: true })),
    deleteBug: vi.fn<RequestHandlers["deleteBug"]>(() => Promise.resolve({ ok: true })),
    correctStep: vi.fn<RequestHandlers["correctStep"]>(() => Promise.resolve({ ok: true })),
    deleteStep: vi.fn<RequestHandlers["deleteStep"]>(() => Promise.resolve({ ok: true })),
    runScript: vi.fn<RequestHandlers["runScript"]>(() => Promise.resolve({ ok: true })),
    addScript: vi.fn<RequestHandlers["addScript"]>(() => Promise.resolve({ ok: true })),
    linkScript: vi.fn<RequestHandlers["linkScript"]>(() => Promise.resolve({ ok: true })),
    deleteScript: vi.fn<RequestHandlers["deleteScript"]>(() => Promise.resolve({ ok: true })),
    deleteScreenshot: vi.fn<RequestHandlers["deleteScreenshot"]>(() =>
      Promise.resolve({ ok: true }),
    ),
    deleteSession: vi.fn<RequestHandlers["deleteSession"]>(() => Promise.resolve({ ok: true })),
  };
  serveRequests(runtime, handlers);
  return { runtime, handlers, client: createSessionClient(runtime) };
}

describe("commands", () => {
  it("reach the matching handler", async () => {
    const { client, handlers } = setup();
    expect(await client.send({ type: "start", tabId: 7 })).toEqual({ ok: true });
    expect(await client.send({ type: "reconnect", tabId: 8 })).toEqual({ ok: true });
    expect(await client.send({ type: "stop" })).toEqual({ ok: true });
    expect(await client.send({ type: "mark-bug" })).toEqual({ ok: true });
    expect(await client.send({ type: "take-screenshot" })).toEqual({ ok: true });
    const details = { title: "Payment fails", severity: "high" } as const;
    const save = { type: "save-bug", sessionId: "a", bugId: "b", details } as const;
    expect(await client.send(save)).toEqual({ ok: true });
    expect(handlers.markBug).toHaveBeenCalledOnce();
    expect(handlers.takeScreenshot).toHaveBeenCalledOnce();
    expect(handlers.saveBug).toHaveBeenCalledWith("a", "b", details);
    expect(await client.sync()).toEqual({ ok: true });
    expect(handlers.start).toHaveBeenCalledWith(7);
    expect(handlers.reconnect).toHaveBeenCalledWith(8);
    expect(handlers.stop).toHaveBeenCalledOnce();
    expect(handlers.sync).toHaveBeenCalledOnce();
  });

  it("reach the matching handler when reviewing", async () => {
    const { client, handlers } = setup();
    const sessionId = "a";
    const correction = { label: "Coupon" };
    await client.send({ type: "delete-bug", sessionId, bugId: "b" });
    await client.send({ type: "correct-step", sessionId, stepId: "c", correction });
    await client.send({ type: "delete-step", sessionId, stepId: "d" });
    await client.send({ type: "delete-screenshot", sessionId, screenshotId: "e" });
    await client.send({ type: "delete-session", sessionId });
    expect(handlers.deleteBug).toHaveBeenCalledWith("a", "b");
    expect(handlers.correctStep).toHaveBeenCalledWith("a", "c", correction);
    expect(handlers.deleteStep).toHaveBeenCalledWith("a", "d");
    expect(handlers.deleteScreenshot).toHaveBeenCalledWith("a", "e");
    expect(handlers.deleteSession).toHaveBeenCalledWith("a");
  });

  it("return the error of the session", async () => {
    const { client, handlers } = setup();
    const failure = { ok: false, error: { type: "page-restricted" } } as const;
    handlers.start.mockResolvedValueOnce(failure);
    expect(await client.send({ type: "start", tabId: 7 })).toEqual(failure);
  });

  it("return unexpected failures of the worker", async () => {
    const { client, handlers } = setup();
    handlers.stop.mockRejectedValueOnce(new Error("Disk full"));
    expect(await client.send({ type: "stop" })).toEqual({
      ok: false,
      error: { type: "unexpected", message: "Disk full" },
    });
  });

  it("explain that the worker could not be reached", async () => {
    const { client, runtime } = setup();
    runtime.sendMessage.mockRejectedValueOnce(new Error("Extension context invalidated."));
    expect(await client.sync()).toEqual({
      ok: false,
      error: { type: "unexpected", message: "Extension context invalidated." },
    });
  });

  it("are rejected when their shape is invalid", async () => {
    const { handlers, runtime } = setup();
    expect(await runtime.sendMessage({ type: "start", tabId: "7" })).toEqual({
      ok: false,
      error: { type: "invalid-message" },
    });
    expect(handlers.start).not.toHaveBeenCalled();
  });
});

describe("change notices", () => {
  it("reach the panel, which ignores commands from other panels", async () => {
    const { client, runtime } = setup();
    const listener = vi.fn();
    client.onSessionChanged(listener);
    await client.send({ type: "stop" });
    expect(listener).not.toHaveBeenCalled();
    await announceSessionChange(runtime);
    expect(listener).toHaveBeenCalledOnce();
  });

  it("do not fail when the panel is closed", async () => {
    const { runtime } = setup();
    runtime.sendMessage.mockRejectedValueOnce(
      new Error("Could not establish connection. Receiving end does not exist."),
    );
    await expect(announceSessionChange(runtime)).resolves.toBeUndefined();
    runtime.sendMessage.mockRejectedValueOnce(new Error("Unexpected"));
    await expect(announceSessionChange(runtime)).rejects.toThrow("Unexpected");
  });
});

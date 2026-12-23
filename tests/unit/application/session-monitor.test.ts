import { describe, expect, it, vi } from "vitest";
import { announceWrites } from "@/application/announce-writes";
import { createSessionMonitor } from "@/application/session-monitor";
import type { CommandResult } from "@/core/model/session-command";
import { consoleEvent, navigationEvent, screenshot, session, stepEvent } from "../storage/samples";
import { setup } from "./setup";

function monitored(sync: () => Promise<CommandResult> = () => Promise.resolve({ ok: true })) {
  const { store } = setup();
  const notices: (() => void)[] = [];
  const monitor = createSessionMonitor({
    store,
    sync,
    onSessionChanged: (listener) => notices.push(listener),
  });
  const announced = announceWrites(store, () => {
    for (const notify of notices) notify();
  });
  return { store, announced, monitor };
}

describe("session monitor", () => {
  it("waits for the worker before showing a session", async () => {
    const synced = Promise.withResolvers<CommandResult>();
    const { store, monitor } = monitored(() => synced.promise);
    await store.save({ session: session("a") });
    const started = monitor.start();
    expect(monitor.current()).toEqual({ type: "loading" });
    await store.save({ session: session("a", { status: "interrupted" }) });
    synced.resolve({ ok: true });
    await started;
    expect(monitor.current()).toMatchObject({ session: { status: "interrupted" } });
  });

  it("shows the latest session and follows its changes", async () => {
    const { announced, monitor } = monitored();
    await monitor.start();
    expect(monitor.current()).toEqual({ type: "empty" });
    const listener = vi.fn();
    const unsubscribe = monitor.subscribe(listener);
    await announced.save({ session: session("old", { startedAt: 1, status: "stopped" }) });
    await announced.save({ session: session("new", { startedAt: 2 }) });
    await announced.save({ events: [consoleEvent("new", 1, "error")] });
    await vi.waitFor(() => {
      expect(monitor.current()).toMatchObject({
        session: { id: "new" },
        counters: { consoleErrors: 1 },
      });
    });
    expect(listener).toHaveBeenCalled();
    unsubscribe();
    listener.mockClear();
    await announced.deleteSession("new");
    await vi.waitFor(() => {
      expect(monitor.current()).toMatchObject({ session: { id: "old" } });
    });
    expect(listener).not.toHaveBeenCalled();
  });

  it("shows the chosen session until another one is recorded", async () => {
    const { store, monitor } = monitored();
    const stopped = { status: "stopped" } as const;
    await store.save({ session: session("old", { startedAt: 1, ...stopped }) });
    await store.save({
      session: session("new", { startedAt: 2, ...stopped }),
      events: [navigationEvent("old", 1), ...[2, 3, 4, 5, 6, 7, 8].map((n) => stepEvent("old", n))],
      screenshots: [screenshot("old", 1)],
    });
    await monitor.start();
    expect(monitor.current()).toMatchObject({ session: { id: "new" } });
    await monitor.select("old");
    expect(monitor.current()).toMatchObject({
      session: { id: "old" },
      sessions: [{ id: "new" }, { id: "old" }],
      actions: { latest: { length: 8 } },
      screenshots: [{ takenAt: 1 }],
    });
    await store.save({ session: session("active", { startedAt: 3 }) });
    await monitor.refresh();
    expect(monitor.current()).toMatchObject({ session: { id: "active" }, screenshots: [] });
    await store.save({ session: session("active", { startedAt: 3, ...stopped }) });
    await monitor.refresh();
    expect(monitor.current()).toMatchObject({ session: { id: "active" } });
  });

  it("reads only the new events for the tape while recording", async () => {
    const { store, monitor } = monitored();
    await store.save({ session: session("a"), events: [stepEvent("a", 1)] });
    await monitor.start();
    const reads = vi.spyOn(store, "events");
    await store.save({ events: [consoleEvent("a", 2, "error")] });
    await monitor.refresh();
    expect(reads).toHaveBeenLastCalledWith("a", 1);
    expect(monitor.current()).toMatchObject({ marks: { steps: [1_000], errors: [1_000] } });
    await store.save({
      session: session("a", { status: "stopped" }),
      deleted: { events: ["a-event-1"] },
    });
    await monitor.refresh();
    expect(monitor.current()).toMatchObject({ marks: { steps: [], errors: [1_000] } });
  });

  it("joins the notices that arrive while it reads", async () => {
    const { store, monitor } = monitored();
    const reads = vi.spyOn(store, "sessions");
    await Promise.all(Array.from({ length: 20 }, () => monitor.refresh()));
    expect(reads.mock.calls.length).toBeLessThanOrEqual(2);
  });

  it("shows why the state could not be read", async () => {
    const error = { type: "unexpected", message: "Worker unavailable" } as const;
    const { store, monitor } = monitored(() => Promise.resolve({ ok: false, error }));
    await monitor.start();
    expect(monitor.current()).toEqual({ type: "failed", error });
    vi.spyOn(store, "sessions").mockRejectedValueOnce(new Error("Database closed"));
    await monitor.refresh();
    expect(monitor.current()).toMatchObject({ error: { message: "Database closed" } });
  });
});

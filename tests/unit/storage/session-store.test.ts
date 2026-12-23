import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import type { SessionStore } from "@/application/ports";
import type { ConsoleEvent } from "@/core/model/events";
import type { NetworkEntry } from "@/core/model/network";
import { createDatabaseConnection } from "@/platform/storage/database";
import { createSessionStore } from "@/platform/storage/session-store";
import {
  bug,
  consoleEvent,
  navigationEvent,
  networkEntry,
  screenshot,
  session,
  stepEvent,
} from "./samples";

let store: SessionStore;

beforeEach(() => {
  store = createSessionStore(createDatabaseConnection(crypto.randomUUID()));
});

const seqs = (records: { seq: number }[]) => records.map(({ seq }) => seq);

describe("reading evidence", () => {
  it("returns events of one session in order", async () => {
    await store.save({
      events: [10, 2, 1].map((seq) => consoleEvent("a", seq)),
    });
    await store.save({ events: [consoleEvent("b", 3), consoleEvent("a", 5)] });
    expect(seqs(await store.events("a"))).toEqual([1, 2, 5, 10]);
    expect(seqs(await store.events("b"))).toEqual([3]);
    expect(seqs(await store.events("a", 2))).toEqual([5, 10]);
  });

  it("lists the most recent session first", async () => {
    await store.save({ session: session("old", { startedAt: 1 }) });
    await store.save({ session: session("new", { startedAt: 2 }) });
    expect((await store.sessions()).map(({ id }) => id)).toEqual(["new", "old"]);
    expect(await store.session("missing")).toBeNull();
  });

  it("keeps the image of a screenshot", async () => {
    await store.save({
      screenshots: [screenshot("a", 1)],
      bugs: [bug("a", 2), bug("a", 1)],
    });
    const [saved] = await store.screenshots("a");
    expect(await saved?.image.text()).toBe("image");
    expect((await store.bugs("a")).map(({ markedAt }) => markedAt)).toEqual([1, 2]);
  });

  it("finds the last number used by events and requests", async () => {
    expect(await store.lastSeq("a")).toBe(0);
    await store.save({
      events: [consoleEvent("a", 4)],
      networkEntries: [networkEntry("a", 7)],
    });
    await store.save({ events: [consoleEvent("b", 90)] });
    expect(await store.lastSeq("a")).toBe(7);
  });
});

it("deletes evidence in the same operation that saves", async () => {
  await store.save({
    events: [stepEvent("a", 1), stepEvent("a", 2)],
    bugs: [bug("a", 1), bug("a", 2)],
    screenshots: [screenshot("a", 1)],
  });
  await store.save({
    events: [stepEvent("a", 3)],
    deleted: { events: ["a-event-1"], bugs: ["a-bug-1"], screenshots: ["a-screenshot-1"] },
  });
  expect(seqs(await store.events("a"))).toEqual([2, 3]);
  expect((await store.bugs("a")).map(({ id }) => id)).toEqual(["a-bug-2"]);
  expect(await store.screenshots("a")).toEqual([]);
});

describe("counters", () => {
  const withStatus = (seq: number, state: NetworkEntry["state"], status: number) =>
    networkEntry("a", seq, { state, response: { status, statusText: "", headers: [] } });

  it("counts errors and failures of one session, each request once", async () => {
    await store.save({
      events: [
        consoleEvent("a", 1),
        consoleEvent("a", 2, "error"),
        consoleEvent("a", 3, "warning"),
        consoleEvent("b", 1, "error"),
      ],
      networkEntries: [
        networkEntry("a", 4),
        networkEntry("a", 5, { state: "failed" }),
        withStatus(6, "failed", 500),
        withStatus(7, "finished", 404),
        withStatus(8, "pending", 500),
        withStatus(9, "finished", 399),
        networkEntry("b", 2, { state: "failed" }),
      ],
    });
    expect(await store.counters("a")).toEqual({
      consoleMessages: 3,
      consoleErrors: 1,
      requests: 6,
      failedRequests: 4,
      screenshots: 0,
    });
  });

  it("starts at zero", async () => {
    expect(await store.counters("missing")).toEqual({
      consoleMessages: 0,
      consoleErrors: 0,
      requests: 0,
      failedRequests: 0,
      screenshots: 0,
    });
  });
});

describe("recent actions", () => {
  it("mixes steps and navigations in order, without the rest of the events", async () => {
    await store.save({
      events: [
        navigationEvent("a", 1),
        stepEvent("a", 2),
        consoleEvent("a", 3),
        stepEvent("a", 4),
        navigationEvent("a", 5),
        stepEvent("b", 1),
      ],
    });
    const { total, latest } = await store.recentActions("a", 3);
    expect(total).toBe(4);
    expect(seqs(latest)).toEqual([2, 4, 5]);
    expect(await store.recentActions("missing", 3)).toEqual({ total: 0, latest: [] });
  });
});

describe("network entries", () => {
  it("updates a request when it finishes", async () => {
    await store.save({ networkEntries: [networkEntry("a", 1)] });
    await store.save({
      networkEntries: [networkEntry("a", 1, { state: "finished" })],
    });
    expect((await store.networkEntries("a")).map(({ state }) => state)).toEqual(["finished"]);
  });

  it("finds the last redirect of a request", async () => {
    await store.save({
      networkEntries: [0, 1, 2].map((hop) => networkEntry("a", hop + 1, { requestId: "r", hop })),
    });
    expect((await store.latestNetworkEntry("a", "r"))?.hop).toBe(2);
    expect(await store.latestNetworkEntry("b", "r")).toBeNull();
  });
});

describe("failed writes", () => {
  it("rejects and keeps nothing when a record cannot be stored", async () => {
    const broken = consoleEvent("a", 2);
    (broken.value as ConsoleEvent).text = (() => "not cloneable") as unknown as string;
    await expect(
      store.save({
        session: session("a"),
        events: [consoleEvent("a", 1), broken],
      }),
    ).rejects.toThrow();
    expect(await store.events("a")).toEqual([]);
    expect(await store.session("a")).toBeNull();
  });

  it("rejects and keeps nothing when a number is repeated", async () => {
    await store.save({ events: [consoleEvent("a", 1)] });
    const repeated = consoleEvent("a", 1);
    repeated.value.id = "another";
    await expect(store.save({ events: [consoleEvent("a", 2), repeated] })).rejects.toMatchObject({
      name: "ConstraintError",
    });
    expect(seqs(await store.events("a"))).toEqual([1]);
  });
});

it("deletes everything that belongs to a session", async () => {
  for (const id of ["a", "b"]) {
    await store.save({
      session: session(id),
      events: [consoleEvent(id, 1)],
      networkEntries: [networkEntry(id, 2)],
      bugs: [bug(id, 1)],
      screenshots: [screenshot(id, 1)],
    });
  }
  await store.deleteSession("a");
  const everything = (id: string) =>
    Promise.all([
      store.session(id),
      store.events(id),
      store.networkEntries(id),
      store.bugs(id),
      store.screenshots(id),
    ]);
  expect(await everything("a")).toEqual([null, [], [], [], []]);
  expect((await everything("b")).flat()).toHaveLength(5);
});

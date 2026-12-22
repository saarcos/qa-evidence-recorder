import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import { createDatabaseConnection } from "@/platform/storage/database";
import { MIGRATIONS } from "@/platform/storage/migrations";
import { createSessionStore } from "@/platform/storage/session-store";
import { consoleEvent } from "./samples";

it("runs only the pending migrations and keeps existing evidence", async () => {
  const name = crypto.randomUUID();
  await createSessionStore(createDatabaseConnection(name)).save({
    events: [consoleEvent("a", 1)],
  });

  const applied: string[] = [];
  const upgraded = createDatabaseConnection(name, [
    ...MIGRATIONS.map(() => () => {
      applied.push("old");
    }),
    () => {
      applied.push("new");
    },
  ]);

  expect(await createSessionStore(upgraded).events("a")).toHaveLength(1);
  expect(applied).toEqual(["new"]);
});

it("counts evidence saved before the counters existed", async () => {
  const name = crypto.randomUUID();
  const previous = createDatabaseConnection(name, MIGRATIONS.slice(0, 1));
  await createSessionStore(previous).save({ events: [consoleEvent("a", 1)] });

  const upgraded = createSessionStore(createDatabaseConnection(name));
  expect(await upgraded.counters("a")).toMatchObject({ consoleMessages: 1, requests: 0 });
  expect(await upgraded.recentActions("a", 5)).toEqual({ total: 0, latest: [] });
});

it("opens again after a failed attempt", async () => {
  let attempts = 0;
  const connect = createDatabaseConnection(crypto.randomUUID(), [
    (database, transaction) => {
      attempts += 1;
      if (attempts === 1) throw new Error("migration failed");
      return MIGRATIONS[0]?.(database, transaction);
    },
  ]);
  await expect(connect()).rejects.toThrow("migration failed");
  await expect(connect()).resolves.toMatchObject({ version: 1 });
});

it("shares one connection", async () => {
  const connect = createDatabaseConnection(crypto.randomUUID());
  expect(await connect()).toBe(await connect());
});

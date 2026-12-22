import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { deleteSession } from "@/application/delete-session";
import { redactNetworkEntry } from "@/core/redaction/redact";
import { createDatabaseConnection } from "@/platform/storage/database";
import {
  createSecretVault,
  type VaultArea,
} from "@/platform/storage/secret-vault";
import { createSessionStore } from "@/platform/storage/session-store";
import { networkEntry, session } from "./samples";

function memoryArea(quota = Infinity) {
  let items: Record<string, unknown> = {};
  const area = {
    get: () => Promise.resolve({ ...items }),
    set: (added: Record<string, unknown>) => {
      const next = { ...items, ...added };
      if (JSON.stringify(next).length > quota) {
        return Promise.reject(
          new Error("Session storage quota bytes exceeded."),
        );
      }
      items = next;
      return Promise.resolve();
    },
    remove: (keys: string[]) => {
      items = Object.fromEntries(
        Object.entries(items).filter(([key]) => !keys.includes(key)),
      );
      return Promise.resolve();
    },
  };
  return { area: area, size: () => Object.keys(items).length };
}

describe("secret vault", () => {
  it("keeps the tokens of each session apart", async () => {
    const vault = createSecretVault(memoryArea().area);
    await vault.add("a", [{ id: "1", value: "one" }]);
    await vault.add("b", [{ id: "2", value: "two" }]);
    expect(await vault.tokens("a")).toEqual([{ id: "1", value: "one" }]);
    await vault.clear("a");
    expect(await vault.tokens("a")).toEqual([]);
    expect(await vault.tokens("b")).toHaveLength(1);
  });

  it("stores a repeated token once", async () => {
    const { area, size } = memoryArea();
    const vault = createSecretVault(area);
    for (const seq of [1, 2]) {
      const known = new Map(
        (await vault.tokens("a")).map(({ id, value }) => [value, id]),
      );
      const { newTokens } = redactNetworkEntry(
        {
          ...networkEntry("a", seq).value,
          request: {
            method: "GET",
            url: "https://a.test/?token=same",
            headers: [],
          },
        },
        { createId: () => crypto.randomUUID(), knownTokens: known },
      );
      await vault.add("a", newTokens);
    }
    expect(size()).toBe(1);
  });

  it("stores what fits and reports the rest when memory is full", async () => {
    const vault = createSecretVault(memoryArea(80).area);
    const result = await vault.add("a", [
      { id: "1", value: "short" },
      { id: "2", value: "x".repeat(100) },
      { id: "3", value: "small" },
    ]);
    expect(result).toEqual({ unstoredIds: ["2"] });
    expect((await vault.tokens("a")).map(({ id }) => id)).toEqual(["1", "3"]);
  });

  it("does not hide other failures", async () => {
    const { area } = memoryArea();
    const failing = {
      ...area,
      set: () => Promise.reject(new Error("disconnected")),
    };
    await expect(
      createSecretVault(failing as VaultArea).add("a", [
        { id: "1", value: "one" },
      ]),
    ).rejects.toThrow("disconnected");
  });

  it("is emptied when its session is deleted", async () => {
    const vault = createSecretVault(memoryArea().area);
    const store = createSessionStore(
      createDatabaseConnection(crypto.randomUUID()),
    );
    await store.save({ session: session("a") });
    await vault.add("a", [{ id: "1", value: "one" }]);
    await deleteSession("a", { store, vault });
    expect(await vault.tokens("a")).toEqual([]);
    expect(await store.session("a")).toBeNull();
  });
});

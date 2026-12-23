import type { DeletedEvidence, SessionStore, TesterAction } from "@/application/ports";
import type { ScriptEvent, SessionEvent } from "@/core/model/events";
import { FIRST_ERROR_STATUS, type NetworkEntry } from "@/core/model/network";
import type { Redacted } from "@/core/redaction/redact";
import type { DatabaseConnection } from "./database";
import type { EvidenceSchema } from "./migrations";

const EVIDENCE_STORES = ["events", "networkEntries", "bugs", "screenshots"] as const;
const ALL_STORES = ["sessions", ...EVIDENCE_STORES] as const;

const inSession = (sessionId: string, after = -Infinity) =>
  IDBKeyRange.bound([sessionId, after], [sessionId, Infinity], true);

const ofType = (sessionId: string, type: SessionEvent["type"]) =>
  IDBKeyRange.bound([sessionId, type, -Infinity], [sessionId, type, Infinity]);

export function createSessionStore(connect: DatabaseConnection): SessionStore {
  return {
    async save({
      session,
      events = [],
      networkEntries = [],
      bugs = [],
      screenshots = [],
      deleted = {},
    }) {
      const database = await connect();
      const transaction = database.transaction(ALL_STORES, "readwrite");
      const put = async <Name extends (typeof ALL_STORES)[number]>(
        name: Name,
        { value }: Redacted<EvidenceSchema[Name]["value"]>,
      ) => {
        await transaction.objectStore(name).put(value);
      };
      const remove = (name: keyof DeletedEvidence) =>
        (deleted[name] ?? []).map((id) => transaction.objectStore(name).delete(id));
      const writes = Promise.all([
        ...(session ? [put("sessions", session)] : []),
        ...events.map((event) => put("events", event)),
        ...networkEntries.map((entry) => put("networkEntries", entry)),
        ...bugs.map((bug) => put("bugs", bug)),
        ...screenshots.map((screenshot) => put("screenshots", screenshot)),
        ...remove("events"),
        ...remove("bugs"),
        ...remove("screenshots"),
      ]).catch((error: unknown) => {
        abortIfActive(transaction);
        throw error;
      });
      const [written, committed] = await Promise.allSettled([writes, transaction.done]);
      if (written.status === "rejected") throw written.reason;
      if (committed.status === "rejected") throw committed.reason;
    },

    async deleteSession(sessionId) {
      const transaction = (await connect()).transaction(ALL_STORES, "readwrite");
      const deletions = EVIDENCE_STORES.map(async (name) => {
        const store = transaction.objectStore(name);
        const keys = await store.index("bySession").getAllKeys(inSession(sessionId));
        await Promise.all(keys.map((key) => store.delete(key)));
      });
      await Promise.all([
        transaction.objectStore("sessions").delete(sessionId),
        ...deletions,
        transaction.done,
      ]);
    },

    session: async (sessionId) => (await (await connect()).get("sessions", sessionId)) ?? null,

    async sessions() {
      const sessions = await (await connect()).getAll("sessions");
      return sessions.sort((a, b) => b.startedAt - a.startedAt);
    },

    events: async (sessionId, afterSeq = -Infinity) =>
      (await connect()).getAllFromIndex("events", "bySession", inSession(sessionId, afterSeq)),

    networkEntries: async (sessionId) =>
      (await connect()).getAllFromIndex("networkEntries", "bySession", inSession(sessionId)),

    async latestNetworkEntry(sessionId, requestId) {
      const index = (await connect()).transaction("networkEntries").store.index("byRequest");
      const hops = IDBKeyRange.bound(
        [sessionId, requestId, -Infinity],
        [sessionId, requestId, Infinity],
      );
      return (await index.openCursor(hops, "prev"))?.value ?? null;
    },

    bugs: async (sessionId) =>
      (await connect()).getAllFromIndex("bugs", "bySession", inSession(sessionId)),

    screenshots: async (sessionId) =>
      (await connect()).getAllFromIndex("screenshots", "bySession", inSession(sessionId)),

    screenshot: async (screenshotId) =>
      (await (await connect()).get("screenshots", screenshotId)) ?? null,

    async latestEvent<Type extends SessionEvent["type"]>(sessionId: string, type: Type) {
      const index = (await connect()).transaction("events").store.index("byType");
      const cursor = await index.openCursor(ofType(sessionId, type), "prev");
      return (cursor?.value as Extract<SessionEvent, { type: Type }> | undefined) ?? null;
    },

    async lastSeq(sessionId) {
      const transaction = (await connect()).transaction(["events", "networkEntries"]);
      const range = inSession(sessionId);
      const [event, entry] = await Promise.all([
        transaction.objectStore("events").index("bySession").openCursor(range, "prev"),
        transaction.objectStore("networkEntries").index("bySession").openCursor(range, "prev"),
      ]);
      return Math.max(event?.value.seq ?? 0, entry?.value.seq ?? 0);
    },

    async counters(sessionId) {
      const transaction = (await connect()).transaction([
        "events",
        "networkEntries",
        "screenshots",
      ]);
      const byLevel = transaction.objectStore("events").index("byLevel");
      const entries = transaction.objectStore("networkEntries");
      const withErrorStatus = (state: NetworkEntry["state"]) =>
        entries
          .index("byStatus")
          .count(
            IDBKeyRange.bound([sessionId, state, FIRST_ERROR_STATUS], [sessionId, state, Infinity]),
          );
      const [consoleMessages, consoleErrors, requests, screenshots, ...failures] =
        await Promise.all([
          byLevel.count(IDBKeyRange.bound([sessionId], [sessionId, []])),
          byLevel.count([sessionId, "error"]),
          entries.index("bySession").count(inSession(sessionId)),
          transaction.objectStore("screenshots").index("bySession").count(inSession(sessionId)),
          entries.index("byState").count([sessionId, "failed"]),
          withErrorStatus("pending"),
          withErrorStatus("finished"),
        ]);
      return {
        consoleMessages,
        consoleErrors,
        requests,
        failedRequests: failures.reduce((total, count) => total + count, 0),
        screenshots,
      };
    },

    async scripts(sessionId) {
      const range = ofType(sessionId, "script");
      const scripts = await (await connect()).getAllFromIndex("events", "byType", range);
      return scripts as ScriptEvent[];
    },

    async recentActions(sessionId, limit) {
      const index = (await connect()).transaction("events").store.index("byType");
      const latestOf = async (type: TesterAction["type"]) => {
        const range = ofType(sessionId, type);
        const total = await index.count(range);
        const found: TesterAction[] = [];
        let cursor = await index.openCursor(range, "prev");
        while (cursor && found.length < limit) {
          found.push(cursor.value as TesterAction);
          cursor = await cursor.continue();
        }
        return { total, found };
      };
      const [steps, navigations] = await Promise.all([latestOf("step"), latestOf("navigation")]);
      return {
        total: steps.total + navigations.total,
        latest: [...steps.found, ...navigations.found].sort((a, b) => a.seq - b.seq).slice(-limit),
      };
    },
  };
}

function abortIfActive(transaction: { abort: () => void }): void {
  try {
    transaction.abort();
  } catch (error) {
    if (!(error instanceof DOMException && error.name === "InvalidStateError")) throw error;
  }
}

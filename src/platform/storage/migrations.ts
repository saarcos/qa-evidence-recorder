import type { DBSchema, IDBPDatabase, IDBPTransaction, StoreNames } from "idb";
import type { Bug, Screenshot } from "@/core/model/bug";
import type { SessionEvent } from "@/core/model/events";
import type { NetworkEntry } from "@/core/model/network";
import type { Session } from "@/core/model/session";

export interface EvidenceSchema extends DBSchema {
  sessions: { key: string; value: Session };
  events: {
    key: string;
    value: SessionEvent;
    indexes: {
      bySession: [string, number];
      byLevel: [string, string];
      byType: [string, string, number];
    };
  };
  networkEntries: {
    key: string;
    value: NetworkEntry;
    indexes: {
      bySession: [string, number];
      byRequest: [string, string, number];
      byState: [string, string];
      byStatus: [string, string, number];
    };
  };
  bugs: { key: string; value: Bug; indexes: { bySession: [string, number] } };
  screenshots: {
    key: string;
    value: Screenshot;
    indexes: { bySession: [string, number] };
  };
}

export type Migration = (
  database: IDBPDatabase<EvidenceSchema>,
  transaction: IDBPTransaction<
    EvidenceSchema,
    StoreNames<EvidenceSchema>[],
    "versionchange"
  >,
) => void | Promise<void>;

const createStores: Migration = (database) => {
  database.createObjectStore("sessions", { keyPath: "id" });
  database
    .createObjectStore("events", { keyPath: "id" })
    .createIndex("bySession", ["sessionId", "seq"], { unique: true });
  const networkEntries = database.createObjectStore("networkEntries", {
    keyPath: "id",
  });
  networkEntries.createIndex("bySession", ["sessionId", "seq"], {
    unique: true,
  });
  networkEntries.createIndex("byRequest", ["sessionId", "requestId", "hop"]);
  database
    .createObjectStore("bugs", { keyPath: "id" })
    .createIndex("bySession", ["sessionId", "markedAt"]);
  database
    .createObjectStore("screenshots", { keyPath: "id" })
    .createIndex("bySession", ["sessionId", "takenAt"]);
};

const indexCounters: Migration = (_database, transaction) => {
  transaction.objectStore("events").createIndex("byLevel", ["sessionId", "level"]);
  const networkEntries = transaction.objectStore("networkEntries");
  networkEntries.createIndex("byState", ["sessionId", "state"]);
  networkEntries.createIndex("byStatus", ["sessionId", "state", "response.status"]);
};

const indexActions: Migration = (_database, transaction) => {
  transaction.objectStore("events").createIndex("byType", ["sessionId", "type", "seq"]);
};

export const MIGRATIONS: readonly Migration[] = [createStores, indexCounters, indexActions];

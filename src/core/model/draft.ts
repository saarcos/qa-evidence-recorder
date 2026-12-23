import type { SessionEvent } from "./events";
import type { NetworkEntry } from "./network";

type WithoutIdentity<T> = T extends unknown
  ? Omit<T, "id" | "sessionId" | "seq"> & { id?: string }
  : never;

export type EventDraft = WithoutIdentity<SessionEvent>;

export type NetworkEntryDraft = Omit<NetworkEntry, "seq"> & { seq?: number };

import type { SessionEvent } from "./events";

type WithoutIdentity<T> = T extends unknown ? Omit<T, "id" | "sessionId" | "seq"> : never;

export type EventDraft = WithoutIdentity<SessionEvent>;

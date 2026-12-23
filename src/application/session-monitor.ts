import type { Bug } from "@/core/model/bug";
import type { Session } from "@/core/model/session";
import type { CommandError, CommandResult } from "@/core/model/session-command";
import type { RecentActions, SessionCounters, SessionStore } from "./ports";

export type MonitorState =
  | { type: "loading" }
  | { type: "empty" }
  | {
      type: "session";
      session: Session;
      counters: SessionCounters;
      actions: RecentActions;
      bugs: Bug[];
    }
  | { type: "failed"; error: CommandError };

export interface SessionMonitor {
  current: () => MonitorState;
  subscribe: (listener: () => void) => () => void;
  refresh: () => Promise<void>;
  start: () => Promise<void>;
}

interface MonitorDependencies {
  store: Pick<SessionStore, "sessions" | "counters" | "recentActions" | "bugs">;
  sync: () => Promise<CommandResult>;
  onSessionChanged: (listener: () => void) => void;
}

const RECENT_ACTIONS = 6;

export function createSessionMonitor({
  store,
  sync,
  onSessionChanged,
}: MonitorDependencies): SessionMonitor {
  const listeners = new Set<() => void>();
  let state: MonitorState = { type: "loading" };
  let requested = 0;
  let running: Promise<void> | null = null;

  function show(next: MonitorState): void {
    state = next;
    for (const listener of listeners) listener();
  }

  async function read(): Promise<MonitorState> {
    try {
      const [session] = await store.sessions();
      if (!session) return { type: "empty" };
      const [counters, actions, bugs] = await Promise.all([
        store.counters(session.id),
        store.recentActions(session.id, RECENT_ACTIONS),
        store.bugs(session.id),
      ]);
      return { type: "session", session, counters, actions, bugs };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { type: "failed", error: { type: "unexpected", message } };
    }
  }

  async function readUntilCurrent(): Promise<void> {
    let shown = 0;
    while (shown < requested) {
      const reading = requested;
      const next = await read();
      shown = reading;
      show(next);
    }
    running = null;
  }

  function refresh(): Promise<void> {
    requested += 1;
    running ??= readUntilCurrent();
    return running;
  }

  return {
    current: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    refresh,
    async start() {
      const synced = await sync();
      onSessionChanged(() => {
        void refresh();
      });
      if (synced.ok) await refresh();
      else show({ type: "failed", error: synced.error });
    },
  };
}

import type { Bug, Screenshot } from "@/core/model/bug";
import type { Session } from "@/core/model/session";
import type { CommandError, CommandResult } from "@/core/model/session-command";
import type { RecentActions, SessionCounters, SessionStore } from "./ports";

export type MonitorState =
  | { type: "loading" }
  | { type: "empty" }
  | {
      type: "session";
      session: Session;
      sessions: Session[];
      counters: SessionCounters;
      actions: RecentActions;
      bugs: Bug[];
      screenshots: Screenshot[];
    }
  | { type: "failed"; error: CommandError };

export interface SessionMonitor {
  current: () => MonitorState;
  subscribe: (listener: () => void) => () => void;
  refresh: () => Promise<void>;
  select: (sessionId: string) => Promise<void>;
  start: () => Promise<void>;
}

interface MonitorDependencies {
  store: Pick<SessionStore, "sessions" | "counters" | "recentActions" | "bugs" | "screenshots">;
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
  let selectedId: string | null = null;
  let requested = 0;
  let running: Promise<void> | null = null;

  function show(next: MonitorState): void {
    state = next;
    for (const listener of listeners) listener();
  }

  async function read(): Promise<MonitorState> {
    try {
      const sessions = await store.sessions();
      const active = sessions.find(({ status }) => status !== "stopped");
      if (active) selectedId = active.id;
      const session = sessions.find(({ id }) => id === selectedId) ?? sessions[0];
      if (!session) return { type: "empty" };
      const [counters, actions, bugs, screenshots] = await Promise.all([
        store.counters(session.id),
        store.recentActions(session.id, active ? RECENT_ACTIONS : Infinity),
        store.bugs(session.id),
        active ? [] : store.screenshots(session.id),
      ]);
      return { type: "session", session, sessions, counters, actions, bugs, screenshots };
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
    select(sessionId) {
      selectedId = sessionId;
      return refresh();
    },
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

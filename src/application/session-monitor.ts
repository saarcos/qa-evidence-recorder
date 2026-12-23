import type { Bug, Screenshot } from "@/core/model/bug";
import type { ScriptEvent } from "@/core/model/events";
import type { Session, SessionStatus } from "@/core/model/session";
import type { CommandError, CommandResult } from "@/core/model/session-command";
import { addMarks, NO_MARKS, type TapeMarks } from "@/core/report/session-tape";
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
      scripts: ScriptEvent[];
      bugs: Bug[];
      screenshots: Screenshot[];
      marks: TapeMarks;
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
  store: Pick<
    SessionStore,
    "sessions" | "counters" | "recentActions" | "bugs" | "screenshots" | "events" | "scripts"
  >;
  sync: () => Promise<CommandResult>;
  onSessionChanged: (listener: () => void) => void;
}

const RECENT_ACTIONS = 6;

interface KnownMarks {
  sessionId: string;
  status: SessionStatus;
  lastSeq: number;
  marks: TapeMarks;
}

export function createSessionMonitor({
  store,
  sync,
  onSessionChanged,
}: MonitorDependencies): SessionMonitor {
  const listeners = new Set<() => void>();
  let state: MonitorState = { type: "loading" };
  let selectedId: string | null = null;
  let known: KnownMarks | null = null;
  let requested = 0;
  let running: Promise<void> | null = null;

  function show(next: MonitorState): void {
    state = next;
    for (const listener of listeners) listener();
  }

  async function readMarks({ id, status }: Session): Promise<TapeMarks> {
    const isCurrent = known?.sessionId === id && known.status === status && status !== "stopped";
    const { lastSeq, marks } = isCurrent && known ? known : { lastSeq: 0, marks: NO_MARKS };
    const events = await store.events(id, lastSeq);
    known = {
      sessionId: id,
      status,
      lastSeq: events.at(-1)?.seq ?? lastSeq,
      marks: addMarks(marks, events),
    };
    return known.marks;
  }

  async function read(): Promise<MonitorState> {
    try {
      const sessions = await store.sessions();
      const active = sessions.find(({ status }) => status !== "stopped");
      if (active) selectedId = active.id;
      const session = sessions.find(({ id }) => id === selectedId) ?? sessions[0];
      if (!session) return { type: "empty" };
      const [counters, actions, scripts, bugs, screenshots, marks] = await Promise.all([
        store.counters(session.id),
        store.recentActions(session.id, active ? RECENT_ACTIONS : Infinity),
        store.scripts(session.id),
        store.bugs(session.id),
        active ? [] : store.screenshots(session.id),
        readMarks(session),
      ]);
      return {
        type: "session",
        session,
        sessions,
        counters,
        actions,
        scripts,
        bugs,
        screenshots,
        marks,
      };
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

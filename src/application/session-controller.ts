import type { GapEvent, GapReason } from "@/core/model/events";
import {
  transition,
  type InvalidTransition,
  type Session,
  type SessionSignal,
  type SessionStatus,
} from "@/core/model/session";
import { deleteSession } from "./delete-session";
import type { EventPipeline } from "./event-pipeline";
import type { Clock, DebuggerPort, Disconnection, SecretVault, SessionStore } from "./ports";
import { createSerialQueue } from "./serial-queue";

export type SessionError =
  | InvalidTransition
  | { type: "session-active"; sessionId: string }
  | { type: "connection-failed"; message: string };

export type SessionResult = { ok: true; session: Session } | { ok: false; error: SessionError };

export interface SessionController {
  start: (tabId: number) => Promise<SessionResult>;
  stop: () => Promise<SessionResult>;
  reconnect: (tabId: number) => Promise<SessionResult>;
  recover: () => Promise<void>;
  handleDisconnection: (disconnection: Disconnection) => Promise<void>;
}

interface ControllerDependencies {
  connection: DebuggerPort;
  store: SessionStore;
  vault: SecretVault;
  pipeline: EventPipeline;
  clock: Clock;
}

const SCHEMA_VERSION = 1;

export function createSessionController({
  connection,
  store,
  vault,
  pipeline,
  clock,
}: ControllerDependencies): SessionController {
  const inOrder = createSerialQueue();

  const activeSession = async () =>
    (await store.sessions()).find(({ status }) => status !== "stopped") ?? null;

  async function connect(tabId: number): Promise<SessionError | null> {
    try {
      await connection.connect(tabId);
      return null;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { type: "connection-failed", message };
    }
  }

  async function interrupt(session: Session, reason: GapReason): Promise<void> {
    const next = advance(session, "disconnected");
    if (!next.ok) return;
    await pipeline.write(session.id, {
      session: {
        ...next.session,
        tabId: reason === "tab-closed" ? null : session.tabId,
      },
      drafts: [{ type: "gap", at: clock.now(), reason }],
    });
  }

  async function openGap(sessionId: string): Promise<GapEvent | undefined> {
    const events = await store.events(sessionId);
    return events.findLast(
      (event): event is GapEvent =>
        event.type === "gap" && event.reason !== "write-failed" && event.resumedAt === undefined,
    );
  }

  return {
    start: (tabId) =>
      inOrder(async () => {
        const active = await activeSession();
        if (active) {
          return {
            ok: false,
            error: { type: "session-active", sessionId: active.id },
          };
        }
        const session: Session = {
          id: crypto.randomUUID(),
          schemaVersion: SCHEMA_VERSION,
          status: "starting",
          tabId,
          startedAt: clock.now(),
          environment: null,
          uncapturedChannels: [],
          build: { value: null, source: "none" },
        };
        await pipeline.write(session.id, { session });
        const error = await connect(tabId);
        if (error) {
          await deleteSession(session.id, { store, vault });
          return { ok: false, error };
        }
        const recording = advance(session, "connected");
        if (recording.ok) await pipeline.write(session.id, { session: recording.session });
        return recording;
      }),

    stop: () =>
      inOrder(async () => {
        const session = await activeSession();
        if (!session) return invalid("idle", "stop");
        const stopped = advance(session, "stop");
        if (!stopped.ok) return stopped;
        const ended = { ...stopped.session, endedAt: clock.now() };
        await pipeline.write(session.id, { session: ended });
        if (session.status === "recording" && session.tabId !== null) {
          await connection.disconnect(session.tabId);
        }
        return { ok: true, session: ended };
      }),

    reconnect: (tabId) =>
      inOrder(async () => {
        const session = await activeSession();
        if (!session) return invalid("idle", "reconnected");
        const next = advance(session, "reconnected");
        if (!next.ok) return next;
        const error = await connect(tabId);
        if (error) return { ok: false, error };
        const resumed = { ...next.session, tabId };
        const gap = await openGap(session.id);
        await pipeline.write(session.id, {
          session: resumed,
          updatedEvents: gap ? [{ ...gap, resumedAt: clock.now() }] : [],
        });
        return { ok: true, session: resumed };
      }),

    recover: () =>
      inOrder(async () => {
        const session = await activeSession();
        if (!session || session.status === "interrupted") return;
        const { tabId } = session;
        if (session.status === "starting") {
          if (tabId !== null) await connection.disconnect(tabId);
          await deleteSession(session.id, { store, vault });
          return;
        }
        if (tabId !== null && (await connection.isConnected(tabId))) return;
        await interrupt(session, "worker-restarted");
      }),

    handleDisconnection: ({ tabId, reason }) =>
      inOrder(async () => {
        const session = await activeSession();
        if (session?.tabId === tabId) await interrupt(session, reason);
      }),
  };
}

function advance(session: Session, signal: SessionSignal): SessionResult {
  const result = transition(session.status, signal);
  if (!result.ok) return result;
  if (result.state === "idle") return invalid(session.status, signal);
  return { ok: true, session: { ...session, status: result.state } };
}

function invalid(from: SessionStatus | "idle", signal: SessionSignal): SessionResult {
  return { ok: false, error: { type: "invalid-transition", from, signal } };
}

import type { DialogEvent, GapEvent, GapReason, SessionEvent } from "@/core/model/events";
import {
  transition,
  type Session,
  type SessionSignal,
  type SessionStatus,
  type UncapturedChannel,
} from "@/core/model/session";
import type { SessionError } from "@/core/model/session-command";
import { deleteSession } from "./delete-session";
import type { EventPipeline, EvidenceWrite } from "./event-pipeline";
import { createNetworkRecorder } from "./network-recorder";
import {
  RestrictedPageError,
  type Clock,
  type DebuggerPort,
  type Disconnection,
  type SecretVault,
  type SessionStore,
  type TabObservation,
} from "./ports";
import { createSerialQueue } from "./serial-queue";

export type SessionResult = { ok: true; session: Session } | { ok: false; error: SessionError };

export interface SessionController {
  start: (tabId: number) => Promise<SessionResult>;
  stop: () => Promise<SessionResult>;
  reconnect: (tabId: number) => Promise<SessionResult>;
  recover: () => Promise<void>;
  capture: (observed: TabObservation) => Promise<void>;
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
  const network = createNetworkRecorder({ connection, store, pipeline });

  let cached: Session | null = null;
  let replayedUntil = 0;

  async function activeSession(): Promise<Session | null> {
    cached ??= (await store.sessions()).find(({ status }) => status !== "stopped") ?? null;
    return cached;
  }

  async function save(session: Session, evidence: EvidenceWrite = {}): Promise<void> {
    cached = null;
    await pipeline.write(session.id, { ...evidence, session });
    if (session.status !== "stopped") cached = session;
  }

  async function discard(session: Session): Promise<void> {
    cached = null;
    await deleteSession(session.id, { store, vault });
  }

  async function connect(tabId: number): Promise<SessionError | null> {
    try {
      await connection.connect(tabId);
      return null;
    } catch (error) {
      if (error instanceof RestrictedPageError) return { type: "page-restricted" };
      const message = error instanceof Error ? error.message : String(error);
      return { type: "connection-failed", message };
    }
  }

  async function interrupt(session: Session, reason: GapReason): Promise<void> {
    const next = advance(session, "disconnected");
    if (!next.ok) return;
    const tabId = reason === "tab-closed" ? null : session.tabId;
    await save({ ...next.session, tabId }, { drafts: [{ type: "gap", at: clock.now(), reason }] });
  }

  async function noteUncapturedChannel(session: Session, channel: UncapturedChannel) {
    if (session.uncapturedChannels.includes(channel)) return;
    await save({ ...session, uncapturedChannels: [...session.uncapturedChannels, channel] });
  }

  async function closeDialog(sessionId: string, accepted: boolean): Promise<void> {
    await pipeline.write(sessionId, {});
    const dialog = (await store.events(sessionId)).findLast(
      (event): event is DialogEvent => event.type === "dialog",
    );
    if (!dialog || dialog.accepted !== undefined) return;
    await pipeline.write(sessionId, { updatedEvents: [{ ...dialog, accepted }] });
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
        await save(session);
        replayedUntil = session.startedAt;
        const error = await connect(tabId);
        if (error) {
          await discard(session);
          return { ok: false, error };
        }
        const recording = advance(session, "connected");
        if (recording.ok) await save(recording.session);
        return recording;
      }),

    stop: () =>
      inOrder(async () => {
        const session = await activeSession();
        if (!session) return invalid("idle", "stop");
        const stopped = advance(session, "stop");
        if (!stopped.ok) return stopped;
        const ended = { ...stopped.session, endedAt: clock.now() };
        await save(ended);
        await network.forget();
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
        const events = await store.events(session.id);
        replayedUntil = events.reduce((latest, { at }) => Math.max(latest, at), session.startedAt);
        const error = await connect(tabId);
        if (error) return { ok: false, error };
        const resumed = { ...next.session, tabId };
        const gap = events.findLast(isOpenGap);
        await save(resumed, {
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
          await discard(session);
          return;
        }
        if (tabId !== null && (await connection.isConnected(tabId))) return;
        await interrupt(session, "worker-restarted");
      }),

    async capture({ tabId, observation }) {
      const sessionId = await inOrder(async () => {
        const session = await activeSession();
        if (session?.status !== "recording" || session.tabId !== tabId) return null;
        if (observation.type === "event" && observation.draft.at <= replayedUntil) return null;
        if (observation.type === "uncaptured-channel") {
          await noteUncapturedChannel(session, observation.channel);
        }
        return session.id;
      });
      if (sessionId === null) return;
      switch (observation.type) {
        case "event":
          await pipeline.write(sessionId, { drafts: [observation.draft] });
          return;
        case "dialog-closed":
          await closeDialog(sessionId, observation.accepted);
          return;
        case "network":
          await network.record({ sessionId, tabId }, observation.signal);
          return;
        case "uncaptured-channel":
          return;
      }
    },

    handleDisconnection: ({ tabId, reason }) =>
      inOrder(async () => {
        const session = await activeSession();
        if (session?.tabId === tabId) await interrupt(session, reason);
      }),
  };
}

function isOpenGap(event: SessionEvent): event is GapEvent {
  return event.type === "gap" && event.reason !== "write-failed" && event.resumedAt === undefined;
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

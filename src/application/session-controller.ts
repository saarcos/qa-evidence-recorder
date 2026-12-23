import type { BugDetails } from "@/core/model/bug";
import type { GapEvent, GapReason, SessionEvent } from "@/core/model/events";
import type { ManualScript, ScriptSource } from "@/core/model/script";
import {
  transition,
  type Session,
  type SessionSignal,
  type SessionStatus,
  type UncapturedChannel,
} from "@/core/model/session";
import type { CommandResult, SessionError } from "@/core/model/session-command";
import { correctStep, type StepCorrection } from "@/core/model/step-correction";
import { manualBuild } from "@/core/normalize/build";
import { deleteSession } from "./delete-session";
import type { SessionDescriber } from "./describe-session";
import type { EventPipeline, EvidenceWrite } from "./event-pipeline";
import { createBugMarker } from "./mark-bug";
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
import { createScriptRunner } from "./run-script";
import { createSerialQueue } from "./serial-queue";

export type SessionResult = { ok: true; session: Session } | { ok: false; error: SessionError };

export interface SessionController {
  start: (tabId: number) => Promise<SessionResult>;
  stop: () => Promise<SessionResult>;
  reconnect: (tabId: number) => Promise<SessionResult>;
  setBuild: (sessionId: string, value: string) => Promise<SessionResult>;
  markBug: () => Promise<CommandResult>;
  takeScreenshot: () => Promise<CommandResult>;
  saveBug: (sessionId: string, bugId: string, details: BugDetails) => Promise<CommandResult>;
  deleteBug: (sessionId: string, bugId: string) => Promise<CommandResult>;
  correctStep: (
    sessionId: string,
    stepId: string,
    correction: StepCorrection,
  ) => Promise<CommandResult>;
  deleteStep: (sessionId: string, stepId: string) => Promise<CommandResult>;
  runScript: (source: ScriptSource) => Promise<CommandResult>;
  addScript: (sessionId: string, script: ManualScript) => Promise<CommandResult>;
  linkScript: (
    sessionId: string,
    bugId: string,
    scriptId: string,
    linked: boolean,
  ) => Promise<CommandResult>;
  deleteScript: (sessionId: string, scriptId: string) => Promise<CommandResult>;
  deleteScreenshot: (sessionId: string, screenshotId: string) => Promise<CommandResult>;
  deleteSession: (sessionId: string) => Promise<CommandResult>;
  recover: () => Promise<void>;
  capture: (observed: TabObservation) => Promise<void>;
  handleDisconnection: (disconnection: Disconnection) => Promise<void>;
}

interface ControllerDependencies {
  connection: DebuggerPort;
  store: SessionStore;
  vault: SecretVault;
  pipeline: EventPipeline;
  describer: SessionDescriber;
  clock: Clock;
}

const SCHEMA_VERSION = 1;
const NOT_RECORDING: CommandResult = { ok: false, error: { type: "not-recording" } };
const STEP_MISSING: CommandResult = { ok: false, error: { type: "step-missing" } };

export function createSessionController({
  connection,
  store,
  vault,
  pipeline,
  describer,
  clock,
}: ControllerDependencies): SessionController {
  const inOrder = createSerialQueue();
  const network = createNetworkRecorder({ connection, store, pipeline });
  const bugs = createBugMarker({ connection, store, pipeline, clock });
  const scripts = createScriptRunner({ connection, store, bugs, clock });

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
    await bugs.abandonCaptures(session.id);
  }

  async function noteUncapturedChannel(session: Session, channel: UncapturedChannel) {
    if (session.uncapturedChannels.includes(channel)) return;
    await save({ ...session, uncapturedChannels: [...session.uncapturedChannels, channel] });
  }

  async function addTo({ id, tabId }: Session, details: Partial<Session> | null): Promise<void> {
    if (!details) return;
    await inOrder(async () => {
      const session = await activeSession();
      if (session?.id !== id || session.tabId !== tabId) return;
      const build = session.build.source === "manual" ? session.build : details.build;
      await save({ ...session, ...details, ...(build && { build }) });
    });
  }

  async function describeIfNeeded(session: Session | null): Promise<void> {
    if (session?.status !== "recording" || session.tabId === null || session.environment) return;
    const { tabId } = session;
    await Promise.all([
      describer.version(tabId).then((version) => addTo(session, version)),
      describer
        .environment(tabId)
        .then((environment) => addTo(session, environment && { environment })),
    ]);
  }

  async function closeDialog(sessionId: string, accepted: boolean): Promise<void> {
    await pipeline.write(sessionId, {});
    const dialog = await store.latestEvent(sessionId, "dialog");
    if (!dialog || dialog.accepted !== undefined) return;
    await pipeline.write(sessionId, { updatedEvents: [{ ...dialog, accepted }] });
  }

  const review = (sessionId: string, change: (session: Session) => Promise<CommandResult>) =>
    inOrder<CommandResult>(async () => {
      const session = await store.session(sessionId);
      if (!session) return { ok: false, error: { type: "session-missing" } };
      if (session.status !== "stopped")
        return { ok: false, error: { type: "session-in-progress" } };
      return change(session);
    });

  async function recordedAction(sessionId: string, actionId: string) {
    const { latest } = await store.recentActions(sessionId, Infinity);
    return latest.find(({ id }) => id === actionId);
  }

  return {
    async start(tabId) {
      const result = await inOrder<SessionResult>(async () => {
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
      });
      if (result.ok) void describeIfNeeded(result.session);
      return result;
    },

    stop: () =>
      inOrder(async () => {
        const session = await activeSession();
        if (!session) return invalid("idle", "stop");
        const stopped = advance(session, "stop");
        if (!stopped.ok) return stopped;
        await bugs.finishCaptures(session.id);
        const ended = { ...stopped.session, endedAt: clock.now() };
        await save(ended);
        await network.forget();
        if (session.status === "recording" && session.tabId !== null) {
          await connection.disconnect(session.tabId);
        }
        return { ok: true, session: ended };
      }),

    async reconnect(tabId) {
      const result = await inOrder<SessionResult>(async () => {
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
      });
      if (result.ok) void describeIfNeeded(result.session);
      return result;
    },

    setBuild: (sessionId, value) =>
      inOrder(async () => {
        const active = await activeSession();
        const session = active?.id === sessionId ? active : await store.session(sessionId);
        if (!session) return { ok: false, error: { type: "session-missing" } };
        const described = { ...session, build: manualBuild(value) };
        await save(described);
        return { ok: true, session: described };
      }),

    markBug() {
      const markedAt = clock.now();
      return inOrder<CommandResult>(async () => {
        const session = await activeSession();
        if (!session || session.status === "starting") return NOT_RECORDING;
        await bugs.mark(session, markedAt);
        return { ok: true };
      });
    },

    async takeScreenshot() {
      const session = await inOrder(activeSession);
      if (session?.status !== "recording") return NOT_RECORDING;
      return bugs.takeScreenshot(session);
    },

    saveBug: (sessionId, bugId, details) => bugs.saveDetails(sessionId, bugId, details),

    deleteBug: (sessionId, bugId) => bugs.deleteBug(sessionId, bugId),

    correctStep: (sessionId, stepId, correction) =>
      review(sessionId, async () => {
        const step = await recordedAction(sessionId, stepId);
        if (step?.type !== "step") return STEP_MISSING;
        await pipeline.write(sessionId, { updatedEvents: [correctStep(step, correction)] });
        return { ok: true };
      }),

    deleteStep: (sessionId, stepId) =>
      review(sessionId, async () => {
        if (!(await recordedAction(sessionId, stepId))) return STEP_MISSING;
        await pipeline.write(sessionId, { deleted: { events: [stepId] } });
        return { ok: true };
      }),

    async runScript(source) {
      const session = await inOrder(activeSession);
      if (session?.status !== "recording") return NOT_RECORDING;
      return scripts.run(session, source);
    },

    async addScript(sessionId, script) {
      const session = await inOrder(() => store.session(sessionId));
      if (!session) return { ok: false, error: { type: "session-missing" } };
      return scripts.addManual(session, script);
    },

    linkScript: (sessionId, bugId, scriptId, linked) =>
      bugs.linkScript(sessionId, bugId, scriptId, linked),

    deleteScript: (sessionId, scriptId) =>
      review(sessionId, () => bugs.deleteScript(sessionId, scriptId)),

    deleteScreenshot: (sessionId, screenshotId) =>
      review(sessionId, () => bugs.deleteScreenshot(sessionId, screenshotId)),

    deleteSession: (sessionId) =>
      review(sessionId, async (session) => {
        await discard(session);
        return { ok: true };
      }),

    async recover() {
      await inOrder(async () => {
        const session = await activeSession();
        if (!session || session.status === "interrupted") return;
        const { tabId } = session;
        if (session.status === "starting") {
          if (tabId !== null) await connection.disconnect(tabId);
          await discard(session);
          return;
        }
        if (tabId !== null && (await connection.isConnected(tabId))) {
          await bugs.resumeCaptures(session);
          return;
        }
        await interrupt(session, "worker-restarted");
      });
      void inOrder(activeSession).then(describeIfNeeded);
    },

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
          await bugs.resumeCaptures({ id: sessionId, tabId });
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

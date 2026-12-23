import type { Bug, BugDetails, Screenshot } from "@/core/model/bug";
import type { EventDraft } from "@/core/model/draft";
import type { Session } from "@/core/model/session";
import type { CommandResult } from "@/core/model/session-command";
import type { EventPipeline } from "./event-pipeline";
import type { Clock, DebuggerPort, SessionStore } from "./ports";
import { createSerialQueue } from "./serial-queue";

type ScriptDraft = Extract<EventDraft, { type: "script" }>;
type RecordedTab = Pick<Session, "id" | "tabId">;

export interface BugMarker {
  mark: (session: Session, markedAt: number) => Promise<void>;
  takeScreenshot: (session: RecordedTab) => Promise<CommandResult>;
  saveDetails: (sessionId: string, bugId: string, details: BugDetails) => Promise<CommandResult>;
  deleteBug: (sessionId: string, bugId: string) => Promise<CommandResult>;
  deleteScreenshot: (sessionId: string, screenshotId: string) => Promise<CommandResult>;
  recordScript: (sessionId: string, script: ScriptDraft) => Promise<CommandResult>;
  linkScript: (
    sessionId: string,
    bugId: string,
    scriptId: string,
    linked: boolean,
  ) => Promise<CommandResult>;
  deleteScript: (sessionId: string, scriptId: string) => Promise<CommandResult>;
  resumeCaptures: (session: RecordedTab) => Promise<void>;
  finishCaptures: (sessionId: string) => Promise<void>;
  abandonCaptures: (sessionId: string) => Promise<void>;
}

interface MarkerDependencies {
  connection: Pick<DebuggerPort, "captureScreenshot" | "pageUrl">;
  store: Pick<
    SessionStore,
    "bugs" | "latestEvent" | "recentActions" | "screenshot" | "scripts" | "session"
  >;
  pipeline: EventPipeline;
  clock: Clock;
}

const SCRIPT_MISSING: CommandResult = { ok: false, error: { type: "script-missing" } };

function describedBug(bug: Bug, details: BugDetails): Bug {
  const { id, sessionId, markedAt, url, capture, dialogMessage, screenshotIds, scriptIds } = bug;
  return {
    ...details,
    id,
    sessionId,
    status: "ready",
    markedAt,
    url,
    capture,
    ...(dialogMessage !== undefined && { dialogMessage }),
    screenshotIds,
    scriptIds,
  };
}

export function createBugMarker({
  connection,
  store,
  pipeline,
  clock,
}: MarkerDependencies): BugMarker {
  const inOrder = createSerialQueue();
  const capturing = new Map<string, Promise<void>>();

  async function openDialog(sessionId: string) {
    await pipeline.write(sessionId, {});
    const [dialog, gap] = await Promise.all([
      store.latestEvent(sessionId, "dialog"),
      store.latestEvent(sessionId, "gap"),
    ]);
    if (!dialog || dialog.accepted !== undefined) return null;
    const lostTrack = gap !== null && gap.reason !== "write-failed" && gap.seq > dialog.seq;
    return lostTrack ? null : dialog;
  }

  async function lastRecordedUrl(sessionId: string): Promise<string> {
    await pipeline.write(sessionId, {});
    const { latest } = await store.recentActions(sessionId, 1);
    return latest.at(-1)?.url ?? "";
  }

  async function currentUrl({ id, tabId }: RecordedTab): Promise<string> {
    if (tabId === null) return lastRecordedUrl(id);
    try {
      return await connection.pageUrl(tabId);
    } catch {
      return lastRecordedUrl(id);
    }
  }

  async function photograph(session: RecordedTab): Promise<Screenshot | null> {
    if (session.tabId === null) return null;
    try {
      const [image, url] = await Promise.all([
        connection.captureScreenshot(session.tabId),
        currentUrl(session),
      ]);
      return { id: crypto.randomUUID(), sessionId: session.id, takenAt: clock.now(), url, image };
    } catch {
      return null;
    }
  }

  const edit = (
    sessionId: string,
    bugId: string,
    change: (bug: Bug) => Bug,
    screenshots: Screenshot[] = [],
  ) =>
    inOrder(async () => {
      const bug = (await store.bugs(sessionId)).find(({ id }) => id === bugId);
      if (!bug) return false;
      await pipeline.write(sessionId, { bugs: [change(bug)], screenshots });
      return true;
    });

  const failCapture = (sessionId: string, bugId: string) =>
    edit(sessionId, bugId, (bug) =>
      bug.capture === "pending" ? { ...bug, capture: "failed" } : bug,
    );

  async function attach(
    session: RecordedTab,
    bugId: string,
    wasBlocked: boolean,
    photographing: Promise<Screenshot | null>,
  ): Promise<void> {
    const screenshot = await photographing;
    if (screenshot) {
      const withScreenshot = (bug: Bug): Bug => ({
        ...bug,
        capture: "taken",
        screenshotIds: [...bug.screenshotIds, screenshot.id],
      });
      await edit(session.id, bugId, withScreenshot, [screenshot]);
      return;
    }
    if (await openDialog(session.id)) return;
    if (wasBlocked) await attach(session, bugId, false, photograph(session));
    else await failCapture(session.id, bugId);
  }

  async function track(key: string, capture: Promise<void>): Promise<void> {
    capturing.set(key, capture);
    try {
      await capture;
    } finally {
      capturing.delete(key);
    }
  }

  const pendingBugs = async (sessionId: string) =>
    (await store.bugs(sessionId)).filter(({ capture }) => capture === "pending");

  async function abandonCaptures(sessionId: string): Promise<void> {
    for (const { id } of await pendingBugs(sessionId)) await failCapture(sessionId, id);
  }

  return {
    async mark(session, markedAt) {
      const { id: sessionId, status } = session;
      const isRecording = status === "recording";
      const photographing = isRecording ? photograph(session) : null;
      const [url, dialog] = await Promise.all([
        currentUrl(session),
        isRecording ? openDialog(sessionId) : null,
      ]);
      const bug: Bug = {
        id: crypto.randomUUID(),
        sessionId,
        status: "draft",
        markedAt,
        url,
        title: "",
        severity: "medium",
        capture: photographing ? "pending" : "failed",
        ...(dialog && { dialogMessage: dialog.message }),
        screenshotIds: [],
        scriptIds: [],
      };
      await inOrder(async () => {
        const scripts = await store.scripts(sessionId);
        const scriptIds = scripts.filter(({ at }) => at <= markedAt).map(({ id }) => id);
        await pipeline.write(sessionId, { bugs: [{ ...bug, scriptIds }] });
      });
      if (photographing) {
        void track(bug.id, attach(session, bug.id, dialog !== null, photographing));
      }
    },

    async takeScreenshot(session) {
      const screenshot = await photograph(session);
      if (!screenshot) return { ok: false, error: { type: "screenshot-failed" } };
      await pipeline.write(session.id, { screenshots: [screenshot] });
      return { ok: true };
    },

    async saveDetails(sessionId, bugId, details) {
      const saved = await edit(sessionId, bugId, (bug) => describedBug(bug, details));
      return saved ? { ok: true } : { ok: false, error: { type: "bug-missing" } };
    },

    deleteBug: (sessionId, bugId) =>
      inOrder<CommandResult>(async () => {
        const bug = (await store.bugs(sessionId)).find(({ id }) => id === bugId);
        if (!bug) return { ok: false, error: { type: "bug-missing" } };
        await pipeline.write(sessionId, {
          deleted: { bugs: [bugId], screenshots: bug.screenshotIds },
        });
        return { ok: true };
      }),

    deleteScreenshot: (sessionId, screenshotId) =>
      inOrder<CommandResult>(async () => {
        const screenshot = await store.screenshot(screenshotId);
        if (screenshot?.sessionId !== sessionId) {
          return { ok: false, error: { type: "screenshot-missing" } };
        }
        const illustrated = (await store.bugs(sessionId)).filter(({ screenshotIds }) =>
          screenshotIds.includes(screenshotId),
        );
        await pipeline.write(sessionId, {
          bugs: illustrated.map((bug) => ({
            ...bug,
            screenshotIds: bug.screenshotIds.filter((id) => id !== screenshotId),
          })),
          deleted: { screenshots: [screenshotId] },
        });
        return { ok: true };
      }),

    recordScript: (sessionId, script) =>
      inOrder<CommandResult>(async () => {
        if (!(await store.session(sessionId))) {
          return { ok: false, error: { type: "session-missing" } };
        }
        const id = crypto.randomUUID();
        const later = (await store.bugs(sessionId)).filter(({ markedAt }) => script.at <= markedAt);
        await pipeline.write(sessionId, {
          drafts: [{ ...script, id }],
          bugs: later.map((bug) => ({ ...bug, scriptIds: [...bug.scriptIds, id] })),
        });
        return { ok: true };
      }),

    async linkScript(sessionId, bugId, scriptId, linked) {
      const scripts = await store.scripts(sessionId);
      if (!scripts.some(({ id }) => id === scriptId)) return SCRIPT_MISSING;
      const saved = await edit(sessionId, bugId, (bug) => {
        const others = bug.scriptIds.filter((id) => id !== scriptId);
        return { ...bug, scriptIds: linked ? [...others, scriptId] : others };
      });
      return saved ? { ok: true } : { ok: false, error: { type: "bug-missing" } };
    },

    deleteScript: (sessionId, scriptId) =>
      inOrder<CommandResult>(async () => {
        const scripts = await store.scripts(sessionId);
        if (!scripts.some(({ id }) => id === scriptId)) return SCRIPT_MISSING;
        const linked = (await store.bugs(sessionId)).filter(({ scriptIds }) =>
          scriptIds.includes(scriptId),
        );
        await pipeline.write(sessionId, {
          bugs: linked.map((bug) => ({
            ...bug,
            scriptIds: bug.scriptIds.filter((id) => id !== scriptId),
          })),
          deleted: { events: [scriptId] },
        });
        return { ok: true };
      }),

    async resumeCaptures(session) {
      for (const { id } of await pendingBugs(session.id)) {
        if (!capturing.has(id)) void track(id, attach(session, id, false, photograph(session)));
      }
    },

    async finishCaptures(sessionId) {
      if (!(await openDialog(sessionId))) await Promise.allSettled(capturing.values());
      await abandonCaptures(sessionId);
    },

    abandonCaptures,
  };
}

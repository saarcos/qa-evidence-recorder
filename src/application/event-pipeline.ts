import type { Bug, Screenshot } from "@/core/model/bug";
import type { EventDraft, NetworkEntryDraft } from "@/core/model/draft";
import type { SessionEvent } from "@/core/model/events";
import type { Session } from "@/core/model/session";
import {
  redactBug,
  redactEvent,
  redactNetworkEntry,
  redactScreenshot,
  redactSession,
  type RedactionResult,
} from "@/core/redaction/redact";
import type { Clock, DeletedEvidence, SecretVault, SessionStore, SettingsStore } from "./ports";

export interface EvidenceWrite {
  session?: Session;
  drafts?: EventDraft[];
  updatedEvents?: SessionEvent[];
  networkEntries?: NetworkEntryDraft[];
  bugs?: Bug[];
  screenshots?: Screenshot[];
  deleted?: DeletedEvidence;
}

export interface EventPipeline {
  write: (sessionId: string, write: EvidenceWrite) => Promise<void>;
}

interface PendingWrite extends EvidenceWrite {
  sessionId: string;
  resolve: () => void;
  reject: (error: unknown) => void;
}

interface SessionCursor {
  sessionId: string;
  seq: number;
  tokenIds: Map<string, string>;
  networkSeqs: Map<string, number>;
  failedAt: number | null;
}

interface PipelineDependencies {
  store: SessionStore;
  vault: SecretVault;
  settings: Pick<SettingsStore, "read">;
  clock: Clock;
}

const createId = () => crypto.randomUUID();

export function createEventPipeline({
  store,
  vault,
  settings,
  clock,
}: PipelineDependencies): EventPipeline {
  const pending: PendingWrite[] = [];
  let draining = false;
  let cursor: SessionCursor | null = null;

  async function cursorFor(sessionId: string): Promise<SessionCursor> {
    if (cursor?.sessionId !== sessionId) {
      const [seq, tokens] = await Promise.all([store.lastSeq(sessionId), vault.tokens(sessionId)]);
      const tokenIds = new Map(tokens.map(({ id, value }) => [value, id]));
      cursor = { sessionId, seq, tokenIds, networkSeqs: new Map(), failedAt: null };
    }
    return cursor;
  }

  async function save(sessionId: string, writes: PendingWrite[]): Promise<void> {
    const current = await cursorFor(sessionId);
    const drafts = writes.flatMap((write) => write.drafts ?? []);
    if (current.failedAt !== null) {
      drafts.unshift({
        type: "gap",
        at: current.failedAt,
        reason: "write-failed",
      });
    }

    const redact = async <T>({ data, newTokens }: RedactionResult<T>) => {
      for (const { id, value } of newTokens) current.tokenIds.set(value, id);
      await vault.add(sessionId, newTokens);
      return data;
    };
    const { redactionKeys } = await settings.read();
    const options = { createId, extraKeys: redactionKeys, knownTokens: current.tokenIds };
    const session = writes.findLast((write) => write.session)?.session;
    const numbered = drafts.map((draft, index) => ({
      ...draft,
      id: draft.id ?? createId(),
      sessionId,
      seq: current.seq + index + 1,
    }));
    const events = [];
    for (const event of [...writes.flatMap((write) => write.updatedEvents ?? []), ...numbered]) {
      events.push(await redact(redactEvent(event, options)));
    }

    let lastSeq = current.seq + drafts.length;
    const latestEntries = new Map(
      writes.flatMap((write) => write.networkEntries ?? []).map((entry) => [entry.id, entry]),
    );
    const networkSeqs = new Map<string, number>();
    const networkEntries = [];
    for (const entry of latestEntries.values()) {
      const seq = entry.seq ?? current.networkSeqs.get(entry.id) ?? ++lastSeq;
      networkSeqs.set(entry.id, seq);
      networkEntries.push(await redact(redactNetworkEntry({ ...entry, seq }, options)));
    }

    const bugs = [];
    for (const bug of writes.flatMap((write) => write.bugs ?? [])) {
      bugs.push(await redact(redactBug(bug, options)));
    }
    const screenshots = [];
    for (const screenshot of writes.flatMap((write) => write.screenshots ?? [])) {
      screenshots.push(await redact(redactScreenshot(screenshot, options)));
    }

    const deletedIn = (name: keyof DeletedEvidence) =>
      writes.flatMap((write) => write.deleted?.[name] ?? []);

    await store.save({
      events,
      networkEntries,
      bugs,
      screenshots,
      deleted: {
        events: deletedIn("events"),
        bugs: deletedIn("bugs"),
        screenshots: deletedIn("screenshots"),
      },
      ...(session && {
        session: await redact(redactSession(session, options)),
      }),
    });
    current.seq = lastSeq;
    for (const [id, seq] of networkSeqs) current.networkSeqs.set(id, seq);
    current.failedAt = null;
  }

  function takeBatch(sessionId: string): PendingWrite[] {
    const end = pending.findIndex((write) => write.sessionId !== sessionId);
    return pending.splice(0, end === -1 ? pending.length : end);
  }

  async function drain(): Promise<void> {
    if (draining) return;
    draining = true;
    await Promise.resolve();
    for (let next = pending[0]; next; next = pending[0]) {
      const { sessionId } = next;
      const batch = takeBatch(sessionId);
      try {
        await save(sessionId, batch);
        for (const { resolve } of batch) resolve();
      } catch (error) {
        const lostEvidence = batch.some(
          ({ drafts, networkEntries, bugs, screenshots }) =>
            drafts?.length || networkEntries?.length || bugs?.length || screenshots?.length,
        );
        if (cursor?.sessionId === sessionId && lostEvidence) cursor.failedAt ??= clock.now();
        for (const { reject } of batch) reject(error);
      }
    }
    draining = false;
  }

  return {
    write: (sessionId, write) =>
      new Promise((resolve, reject) => {
        pending.push({ ...write, sessionId, resolve, reject });
        void drain();
      }),
  };
}

import type { EventDraft } from "@/core/model/draft";
import type { SessionEvent } from "@/core/model/events";
import type { Session } from "@/core/model/session";
import { redactEvent, redactSession, type RedactionResult } from "@/core/redaction/redact";
import type { Clock, SecretVault, SessionStore } from "./ports";

export interface EvidenceWrite {
  session?: Session;
  drafts?: EventDraft[];
  updatedEvents?: SessionEvent[];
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
  failedAt: number | null;
}

interface PipelineDependencies {
  store: SessionStore;
  vault: SecretVault;
  clock: Clock;
}

const createId = () => crypto.randomUUID();

export function createEventPipeline({ store, vault, clock }: PipelineDependencies): EventPipeline {
  const pending: PendingWrite[] = [];
  let draining = false;
  let cursor: SessionCursor | null = null;

  async function cursorFor(sessionId: string): Promise<SessionCursor> {
    if (cursor?.sessionId !== sessionId) {
      const [seq, tokens] = await Promise.all([store.lastSeq(sessionId), vault.tokens(sessionId)]);
      const tokenIds = new Map(tokens.map(({ id, value }) => [value, id]));
      cursor = { sessionId, seq, tokenIds, failedAt: null };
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
    const options = { createId, knownTokens: current.tokenIds };
    const session = writes.findLast((write) => write.session)?.session;
    const numbered = drafts.map((draft, index) => ({
      ...draft,
      id: createId(),
      sessionId,
      seq: current.seq + index + 1,
    }));
    const events = [];
    for (const event of [...writes.flatMap((write) => write.updatedEvents ?? []), ...numbered]) {
      events.push(await redact(redactEvent(event, options)));
    }

    await store.save({
      events,
      ...(session && {
        session: await redact(redactSession(session, options)),
      }),
    });
    current.seq += drafts.length;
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
        const lostEvidence = batch.some(({ drafts }) => drafts?.length);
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

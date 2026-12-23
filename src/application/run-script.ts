import type { SessionEvent } from "@/core/model/events";
import type { ManualScript, ScriptSource } from "@/core/model/script";
import type { Session } from "@/core/model/session";
import type { CommandResult } from "@/core/model/session-command";
import { isAction } from "@/core/report/timeline";
import type { BugMarker } from "./mark-bug";
import type { Clock, DebuggerPort, SessionStore } from "./ports";

export interface ScriptRunner {
  run: (session: Session, source: ScriptSource) => Promise<CommandResult>;
  addManual: (session: Session, script: ManualScript) => Promise<CommandResult>;
}

interface RunnerDependencies {
  connection: Pick<DebuggerPort, "pageUrl" | "runScript">;
  store: Pick<SessionStore, "events">;
  bugs: Pick<BugMarker, "recordScript">;
  clock: Clock;
}

const urlAt = (events: SessionEvent[], at: number) =>
  events
    .filter(isAction)
    .filter((action) => action.at <= at)
    .toSorted((a, b) => a.at - b.at || a.seq - b.seq)
    .at(-1)?.url ?? "";

export function createScriptRunner({
  connection,
  store,
  bugs,
  clock,
}: RunnerDependencies): ScriptRunner {
  return {
    async run({ id, tabId }, source) {
      if (tabId === null) return { ok: false, error: { type: "not-recording" } };
      try {
        const url = await connection.pageUrl(tabId);
        const at = clock.now();
        const outcome = await connection.runScript(tabId, source.code);
        const durationMs = clock.now() - at;
        return await bugs.recordScript(id, {
          type: "script",
          origin: "panel",
          ...source,
          ...outcome,
          at,
          durationMs,
          url,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { ok: false, error: { type: "script-failed", message } };
      }
    },

    async addManual({ id, startedAt, endedAt = clock.now() }, script) {
      if (script.at < startedAt || script.at > endedAt) {
        return { ok: false, error: { type: "script-outside-session" } };
      }
      const url = urlAt(await store.events(id), script.at);
      return bugs.recordScript(id, { type: "script", origin: "manual", ...script, url });
    },
  };
}

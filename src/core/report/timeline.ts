import type { Bug } from "../model/bug";
import type {
  ConsoleEvent,
  DialogEvent,
  GapEvent,
  GapReason,
  NavigationEvent,
  ScriptEvent,
  SessionEvent,
  StepEvent,
} from "../model/events";
import { isFailedRequest, type NetworkEntry } from "../model/network";
import type { Session } from "../model/session";
import type { BugWindow } from "../model/settings";
import { actionTexts } from "./action-text";
import { elapsedTime } from "./elapsed-time";
import { bugNumber } from "./file-names";
import { singleLine } from "./markdown";
import { ADDED_MANUALLY } from "./scripts";

export interface TimelineRow {
  at: number;
  until: number;
  seq: number;
  tag: string;
  text: string;
}

interface Evidence {
  session: Pick<Session, "startedAt" | "site">;
  events: readonly SessionEvent[];
  entries: readonly NetworkEntry[];
  bugs: readonly Bug[];
}

const MAX_TEXT_LENGTH = 300;
const TAG_WIDTH = 9;
const FAILED_RESOURCE = "Failed to load resource:";

const GAP_REASONS: Record<Exclude<GapReason, "write-failed">, string> = {
  "debugger-detached": "Chrome disconnected the recorder",
  "tab-closed": "the tab was closed",
  "worker-restarted": "the extension restarted",
};

export const shortened = (text: string) => {
  const line = singleLine(text);
  return line.length > MAX_TEXT_LENGTH ? `${line.slice(0, MAX_TEXT_LENGTH)}…` : line;
};

export const repeatText = (count: number, lastElapsed: number) =>
  count === 1 ? "" : ` (x${String(count)}, last at ${elapsedTime(lastElapsed)})`;

export const isAction = (event: SessionEvent): event is StepEvent | NavigationEvent =>
  event.type === "step" || event.type === "navigation";

function requestText(entry: NetworkEntry, site: string | undefined): string {
  const { request, response, state, error, durationMs } = entry;
  const url = URL.parse(request.url);
  const target = url && url.host === site ? url.pathname + url.search : request.url;
  const outcome =
    state === "failed" ? (error ?? "Failed") : String(response?.status ?? "No response");
  const duration = durationMs === undefined ? "" : ` (${String(Math.round(durationMs))} ms)`;
  return shortened(`${request.method} ${target} -> ${outcome}`) + duration;
}

function dialogText({ kind, message, accepted }: DialogEvent): string {
  const answered = kind !== "alert" && accepted !== undefined;
  const answer = accepted === true ? " -> accepted" : " -> dismissed";
  return `${kind} "${message}"${answered ? answer : ""}`;
}

function scriptText({ name, error, origin }: ScriptEvent): string {
  const ran = name === undefined ? "Ran a script" : `Ran "${name}"`;
  const script = origin === "manual" ? `${ran} (${ADDED_MANUALLY.toLowerCase()})` : ran;
  return error === undefined ? script : `${script} -> ${error}`;
}

function gapText({ reason, resumedAt }: GapEvent, startedAt: number): string {
  if (reason === "write-failed") return "Some evidence could not be saved";
  const end =
    resumedAt === undefined
      ? "It did not resume"
      : `Resumed at ${elapsedTime(resumedAt - startedAt)}`;
  return `Recording interrupted: ${GAP_REASONS[reason]}. ${end}`;
}

export function repeatsFailedRequest(
  { text }: ConsoleEvent,
  failedUrls: ReadonlySet<string>,
): boolean {
  return text.startsWith(FAILED_RESOURCE) && failedUrls.has(text.split(" ").at(-1) ?? "");
}

export function timeline({ session, events, entries, bugs }: Evidence): TimelineRow[] {
  const failures = entries.filter(isFailedRequest);
  const failedUrls = new Set(failures.map(({ request }) => request.url));
  const actions = events.filter(isAction);
  const actionTextById = new Map(
    actionTexts(actions).map((text, index) => [actions[index]?.id, text]),
  );

  const rowOf = (event: SessionEvent): TimelineRow | null => {
    const { at, seq } = event;
    const row = (tag: string, text: string, until = at) => ({
      at,
      until,
      seq,
      tag,
      text: shortened(text),
    });
    switch (event.type) {
      case "step":
      case "navigation":
        return row("STEP", actionTextById.get(event.id) ?? "");
      case "console":
        return event.level === "error" && !repeatsFailedRequest(event, failedUrls)
          ? row("CONSOLE", event.text)
          : null;
      case "dialog":
        return row("DIALOG", dialogText(event));
      case "script":
        return row("SCRIPT", scriptText(event));
      case "gap":
        return row(
          "GAP",
          gapText(event, session.startedAt),
          event.reason === "write-failed" ? at : (event.resumedAt ?? Infinity),
        );
    }
  };

  const requestRows = failures.map((entry): TimelineRow => {
    const at = entry.startedAt + (entry.durationMs ?? 0);
    const text = requestText(entry, session.site);
    return { at, until: at, seq: entry.seq, tag: "NETWORK", text };
  });
  const bugRows = bugs.map(
    ({ markedAt, title }, index): TimelineRow => ({
      at: markedAt,
      until: markedAt,
      seq: Infinity,
      tag: `BUG ${bugNumber(index)}`,
      text: shortened(title),
    }),
  );
  return [...events.flatMap((event) => rowOf(event) ?? []), ...requestRows, ...bugRows].sort(
    (a, b) => a.at - b.at || (a.seq === b.seq ? 0 : a.seq - b.seq),
  );
}

export const windowText = ({ beforeSeconds, afterSeconds }: BugWindow) =>
  `${String(beforeSeconds)} s before to ${String(afterSeconds)} s after`;

export function aroundBug<T extends { at: number; until?: number }>(
  items: readonly T[],
  markedAt: number,
  { beforeSeconds, afterSeconds }: BugWindow,
): T[] {
  const from = markedAt - beforeSeconds * 1_000;
  const to = markedAt + afterSeconds * 1_000;
  return items.filter(({ at, until = at }) => at <= to && until >= from);
}

export function timelineLines(rows: readonly TimelineRow[], startedAt: number): string[] {
  const runs: { row: TimelineRow; count: number; lastAt: number }[] = [];
  for (const row of rows) {
    const run = runs.at(-1);
    if (run?.row.tag === row.tag && run.row.text === row.text && row.tag === "CONSOLE") {
      run.count += 1;
      run.lastAt = row.at;
    } else {
      runs.push({ row, count: 1, lastAt: row.at });
    }
  }
  return runs.map(({ row: { at, tag, text }, count, lastAt }) => {
    const repeats = repeatText(count, lastAt - startedAt);
    return `${elapsedTime(at - startedAt)}  ${tag.padEnd(TAG_WIDTH)}${text}${repeats}`;
  });
}

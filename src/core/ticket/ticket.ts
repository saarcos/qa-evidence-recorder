import type { Bug } from "../model/bug";
import type { NavigationEvent, ScriptEvent, SessionEvent, StepEvent } from "../model/events";
import type { Session } from "../model/session";
import type { BugWindow } from "../model/settings";
import { actionTexts } from "../report/action-text";
import { environmentText } from "../report/environment-text";
import { codeBlock, codeSpan, singleLine } from "../report/markdown";
import { bugScripts, scriptsMarkdown } from "../report/scripts";
import {
  aroundBug,
  isAction,
  timelineLines,
  windowText,
  type TimelineRow,
} from "../report/timeline";
import { fillTemplate } from "./template";

export const MAX_TICKET_STEPS = 15;

export const NOT_DETECTED = "Not detected";
export const NONE_RECORDED = "None recorded";

export interface TicketContent {
  template: string;
  session: Pick<Session, "startedAt" | "environment" | "build">;
  bug: Bug;
  events: readonly SessionEvent[];
  rows: readonly TimelineRow[];
  files: readonly string[];
  bugWindow: BugWindow;
}

type TesterAction = StepEvent | NavigationEvent | ScriptEvent;

export interface ReproSteps {
  texts: string[];
  notes: { before: string | null; after: string | null };
}

export function stepsBefore(
  events: readonly SessionEvent[],
  { markedAt, scriptIds }: Pick<Bug, "markedAt" | "scriptIds">,
): ReproSteps | null {
  const scripts = bugScripts(events, { scriptIds });
  const before = events
    .filter(({ at }) => at <= markedAt)
    .toSorted((a, b) => a.at - b.at || a.seq - b.seq);
  const actions = before.filter(
    (event): event is TesterAction =>
      isAction(event) || (event.type === "script" && scriptIds.includes(event.id)),
  );
  const shown = actions.slice(-MAX_TICKET_STEPS);
  const [first] = shown;
  if (!first) return null;

  const earlier = actions.length - shown.length;
  const hasGap = before.some((event) => event.type === "gap" && event.at >= first.at);
  return {
    texts: actionTexts(shown, scripts),
    notes: {
      before:
        earlier > 0
          ? `${String(earlier)} earlier step${earlier === 1 ? " is" : "s are"} in report.md.`
          : null,
      after: hasGap ? "Part of the recording is missing here. See report.md." : null,
    },
  };
}

export const numbered = (texts: readonly string[]) =>
  texts.map((text, index) => `${String(index + 1)}. ${text}`).join("\n");

function reproSteps(events: readonly SessionEvent[], bug: Bug): string | null {
  const steps = stepsBefore(events, bug);
  if (!steps) return null;
  const { texts, notes } = steps;
  return [notes.before, numbered(texts.map(codeSpan)), notes.after]
    .filter((part) => part !== null)
    .join("\n\n");
}

export function bugTicket({
  template,
  session: { startedAt, environment, build },
  bug,
  events,
  rows,
  files,
  bugWindow,
}: TicketContent): string {
  const nearby = aroundBug(rows, bug.markedAt, bugWindow);
  const linesOf = (tag: string) => {
    const found = nearby.filter((row) => row.tag === tag);
    return found.length === 0 ? null : codeBlock(timelineLines(found, startedAt));
  };
  const consoleErrors = linesOf("CONSOLE");
  const failedRequests = linesOf("NETWORK");
  const evidence = [
    [
      ...files.map((file) => `- ${codeSpan(file)}`),
      ...(bug.dialogMessage === undefined
        ? []
        : [`- Message shown by the page: ${codeSpan(bug.dialogMessage)}`]),
    ].join("\n"),
    `Console errors (${windowText(bugWindow)}):`,
    consoleErrors ?? NONE_RECORDED,
    `Failed requests (${windowText(bugWindow)}):`,
    failedRequests ?? NONE_RECORDED,
  ].join("\n\n");

  return fillTemplate(template, {
    title: singleLine(bug.title),
    summary: bug.summary ?? null,
    severity: bug.severity,
    actual: bug.actual ?? null,
    expected: bug.expected ?? null,
    environment: environment === null ? NOT_DETECTED : codeSpan(environmentText(environment)),
    build: build.value === null ? NOT_DETECTED : codeSpan(build.value),
    url: codeSpan(bug.url),
    steps: reproSteps(events, bug),
    acceptance_criteria: bug.acceptanceCriteria ?? null,
    evidence,
    console_errors: consoleErrors ?? NONE_RECORDED,
    failed_requests: failedRequests ?? NONE_RECORDED,
    scripts: scriptsMarkdown(bugScripts(events, bug), startedAt),
  });
}

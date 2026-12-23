import { SEVERITIES, type Bug, type Severity } from "../model/bug";
import type { ConsoleEvent, SessionEvent } from "../model/events";
import { isFailedRequest, type NetworkEntry } from "../model/network";
import type { Session } from "../model/session";
import { consoleGroups, type ConsoleGroup } from "./console-groups";

export interface SessionSummary {
  durationMs: number | null;
  bugsBySeverity: { severity: Severity; count: number }[];
  consoleErrors: number;
  consoleErrorGroups: ConsoleGroup[];
  failedRequests: number;
  gaps: number;
}

export const consoleMessages = (events: readonly SessionEvent[]): ConsoleEvent[] =>
  events.filter((event) => event.type === "console");

export function summarize(
  { startedAt, endedAt }: Pick<Session, "startedAt" | "endedAt">,
  events: readonly SessionEvent[],
  entries: readonly NetworkEntry[],
  bugs: readonly Bug[],
): SessionSummary {
  const errors = consoleMessages(events).filter(({ level }) => level === "error");
  return {
    durationMs: endedAt === undefined ? null : endedAt - startedAt,
    bugsBySeverity: SEVERITIES.toReversed().flatMap((severity) => {
      const count = bugs.filter((bug) => bug.severity === severity).length;
      return count === 0 ? [] : [{ severity, count }];
    }),
    consoleErrors: errors.length,
    consoleErrorGroups: consoleGroups(errors),
    failedRequests: entries.filter(isFailedRequest).length,
    gaps: events.filter((event) => event.type === "gap").length,
  };
}

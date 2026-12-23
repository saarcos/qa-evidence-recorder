import type { SessionEvent } from "../model/events";
import type { Session } from "../model/session";

export interface TapeGap {
  from: number;
  to: number | null;
}

export interface TapeMarks {
  steps: number[];
  errors: number[];
  gaps: TapeGap[];
}

export type TapeSlot = "step" | "error" | null;

export interface TimeSpan {
  start: number;
  end: number;
}

export const NO_MARKS: TapeMarks = { steps: [], errors: [], gaps: [] };

export function addMarks(marks: TapeMarks, events: readonly SessionEvent[]): TapeMarks {
  const added: TapeMarks = {
    steps: [...marks.steps],
    errors: [...marks.errors],
    gaps: [...marks.gaps],
  };
  for (const event of events) {
    if (event.type === "step" || event.type === "navigation") added.steps.push(event.at);
    if (event.type === "console" && event.level === "error") added.errors.push(event.at);
    if (event.type === "gap" && event.reason !== "write-failed") {
      added.gaps.push({ from: event.at, to: event.resumedAt ?? null });
    }
  }
  return added;
}

export function recordedUntil(session: Session, { gaps }: TapeMarks, now: number): number {
  if (session.status === "stopped") return session.endedAt ?? now;
  if (session.status !== "interrupted") return now;
  return gaps.findLast(({ to }) => to === null)?.from ?? now;
}

export function tapePosition(at: number, { start, end }: TimeSpan): number {
  if (end <= start) return 0;
  return Math.min(Math.max((at - start) / (end - start), 0), 1);
}

export function tapeSlots({ steps, errors }: TapeMarks, span: TimeSpan, count: number): TapeSlot[] {
  const slots = Array.from({ length: count }, (): TapeSlot => null);
  const fill = (times: number[], slot: TapeSlot) => {
    for (const at of times) {
      slots[Math.min(Math.floor(tapePosition(at, span) * count), count - 1)] = slot;
    }
  };
  fill(steps, "step");
  fill(errors, "error");
  return slots;
}

export function spreadPositions(positions: readonly number[], distance: number): number[] {
  const gap = Math.min(distance, 1 / Math.max(positions.length - 1, 1));
  const spread: number[] = [];
  for (const position of positions) {
    spread.push(Math.max(position, (spread.at(-1) ?? -gap) + gap));
  }
  let limit = 1;
  for (let index = spread.length - 1; index >= 0; index -= 1) {
    const position = Math.min(spread[index] ?? limit, limit);
    spread[index] = position;
    limit = Math.max(position - gap, 0);
  }
  return spread;
}

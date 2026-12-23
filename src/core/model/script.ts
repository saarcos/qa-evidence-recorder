export const MAX_SCRIPT_LENGTH = 20_000;
export const MAX_SCRIPT_NAME_LENGTH = 60;
export const MAX_RESULT_LENGTH = 100_000;

export interface ScriptSource {
  code: string;
  name?: string;
}

export interface ManualScript extends ScriptSource {
  at: number;
  result?: string;
}

export interface SavedScript {
  id: string;
  name: string;
  code: string;
}

export type ScriptOutcome = { result: string } | { error: string };

const DAY_MS = 86_400_000;
const CLOCK = /^(\d{2}):(\d{2})(?::(\d{2}))?$/;

export function timeWithin(clock: string, startedAt: number, endedAt: number): number | null {
  const [, hours, minutes, seconds = "0"] = CLOCK.exec(clock) ?? [];
  if (hours === undefined || minutes === undefined) return null;
  const lastDay = new Date(endedAt);
  const days = Math.ceil((endedAt - startedAt) / DAY_MS) + 1;
  for (let daysBefore = 0; daysBefore < days; daysBefore += 1) {
    const at = new Date(
      lastDay.getFullYear(),
      lastDay.getMonth(),
      lastDay.getDate() - daysBefore,
      Number(hours),
      Number(minutes),
      Number(seconds),
    ).getTime();
    if (at <= endedAt && at + 1_000 > startedAt) return Math.max(at, startedAt);
  }
  return null;
}

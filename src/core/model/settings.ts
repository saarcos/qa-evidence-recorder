export type BuildSource =
  | { kind: "selector"; selector: string }
  | { kind: "variable"; path: string }
  | { kind: "endpoint"; path: string; field?: string };

export type BuildRule = { site: string } & BuildSource;

export interface BugWindow {
  beforeSeconds: number;
  afterSeconds: number;
}

export interface Settings {
  bugWindow: BugWindow;
  buildRules: BuildRule[];
  manualBuilds: Record<string, string>;
  redactionKeys: string[];
}

export const MAX_WINDOW_SECONDS = 600;
export const DEFAULT_BUG_WINDOW: BugWindow = { beforeSeconds: 30, afterSeconds: 5 };

export const VARIABLE_PATH =
  /^[\p{ID_Start}$_][\p{ID_Continue}$]*(?:\.[\p{ID_Start}$_][\p{ID_Continue}$]*)*$/u;
export const FIELD_PATH = /^[^\s.]+(?:\.[^\s.]+)*$/;
export const ENDPOINT_PATH = /^\/(?![/\\])\S*$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

function parseBuildRule(value: unknown): BuildRule | null {
  if (!isRecord(value)) return null;
  const { site, kind, selector, path, field } = value;
  if (typeof site !== "string") return null;
  if (kind === "selector" && typeof selector === "string") return { site, kind, selector };
  if (typeof path !== "string") return null;
  if (kind === "variable" && VARIABLE_PATH.test(path)) return { site, kind, path };
  if (kind === "endpoint" && ENDPOINT_PATH.test(path)) {
    return { site, kind, path, ...(typeof field === "string" && { field }) };
  }
  return null;
}

const secondsOr = (value: unknown, fallback: number) =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= MAX_WINDOW_SECONDS
    ? value
    : fallback;

function parseBugWindow(value: unknown): BugWindow {
  const { beforeSeconds, afterSeconds } = isRecord(value) ? value : {};
  return {
    beforeSeconds: secondsOr(beforeSeconds, DEFAULT_BUG_WINDOW.beforeSeconds),
    afterSeconds: secondsOr(afterSeconds, DEFAULT_BUG_WINDOW.afterSeconds),
  };
}

export function parseSettings(stored: Partial<Record<keyof Settings, unknown>>): Settings {
  const manualBuilds = isRecord(stored.manualBuilds) ? stored.manualBuilds : {};
  return {
    bugWindow: parseBugWindow(stored.bugWindow),
    buildRules: listOf(stored.buildRules).flatMap((rule) => parseBuildRule(rule) ?? []),
    manualBuilds: Object.fromEntries(
      Object.entries(manualBuilds).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      ),
    ),
    redactionKeys: listOf(stored.redactionKeys).filter((key) => typeof key === "string"),
  };
}

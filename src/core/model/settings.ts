export type BuildSource =
  | { kind: "selector"; selector: string }
  | { kind: "variable"; path: string }
  | { kind: "endpoint"; path: string; field?: string };

export type BuildRule = { site: string } & BuildSource;

export interface Settings {
  buildRules: BuildRule[];
  manualBuilds: Record<string, string>;
  redactionKeys: string[];
}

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

export function parseSettings(stored: Partial<Record<keyof Settings, unknown>>): Settings {
  const manualBuilds = isRecord(stored.manualBuilds) ? stored.manualBuilds : {};
  return {
    buildRules: listOf(stored.buildRules).flatMap((rule) => parseBuildRule(rule) ?? []),
    manualBuilds: Object.fromEntries(
      Object.entries(manualBuilds).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      ),
    ),
    redactionKeys: listOf(stored.redactionKeys).filter((key) => typeof key === "string"),
  };
}

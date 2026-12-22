import type { Build } from "../model/session";

export const BUILD_NAMES = ["version", "build", "commit", "release"] as const;
export const MAX_BUILD_LENGTH = 200;

export function buildValue(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = String(value).replace(/\s+/g, " ").trim();
  return text === "" || text.length > MAX_BUILD_LENGTH ? null : text;
}

const property = (value: unknown, name: string): unknown =>
  typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)[name]
    : undefined;

function parsedJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export function endpointBuild(text: string, field?: string): string | null {
  const parsed = parsedJson(text);
  if (field !== undefined) return buildValue(field.split(".").reduce(property, parsed));
  if (parsed === undefined) return /[<{]/.test(text) ? null : buildValue(text);
  if (typeof parsed !== "object") return buildValue(parsed);
  for (const name of BUILD_NAMES) {
    const found = buildValue(property(parsed, name));
    if (found !== null) return found;
  }
  return null;
}

export function detectedBuild(fromRule: string | null, fromMeta: string | null): Build {
  if (fromRule !== null) return { value: fromRule, source: "rule" };
  if (fromMeta !== null) return { value: fromMeta, source: "meta" };
  return { value: null, source: "none" };
}

export function manualBuild(text: string): Build {
  const value = buildValue(text);
  return value === null ? { value, source: "none" } : { value, source: "manual" };
}

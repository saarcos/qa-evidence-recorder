import { MAX_SCRIPT_LENGTH, MAX_SCRIPT_NAME_LENGTH, type SavedScript } from "./script";
import {
  DEFAULT_TEMPLATE,
  MAX_TEMPLATE_LENGTH,
  MAX_TEMPLATE_NAME_LENGTH,
  type TicketTemplate,
} from "./ticket-template";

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
  ticketTemplates: TicketTemplate[];
  lastTemplateId: string | null;
  extraInstructions: string;
  savedScripts: SavedScript[];
}

export const MAX_INSTRUCTIONS_LENGTH = 5_000;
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

const isTextUpTo = (value: unknown, limit: number): value is string =>
  typeof value === "string" && value.trim() !== "" && value.length <= limit;

function parseTemplate(value: unknown): TicketTemplate | null {
  if (!isRecord(value)) return null;
  const { id, name, text } = value;
  if (typeof id !== "string" || !isTextUpTo(name, MAX_TEMPLATE_NAME_LENGTH)) return null;
  return isTextUpTo(text, MAX_TEMPLATE_LENGTH) ? { id, name, text } : null;
}

function parseSavedScript(value: unknown): SavedScript | null {
  if (!isRecord(value)) return null;
  const { id, name, code } = value;
  if (typeof id !== "string" || !isTextUpTo(name, MAX_SCRIPT_NAME_LENGTH)) return null;
  return isTextUpTo(code, MAX_SCRIPT_LENGTH) ? { id, name, code } : null;
}

export function parseSettings(stored: Partial<Record<keyof Settings, unknown>>): Settings {
  const manualBuilds = isRecord(stored.manualBuilds) ? stored.manualBuilds : {};
  const templates = listOf(stored.ticketTemplates).flatMap((saved) => parseTemplate(saved) ?? []);
  return {
    bugWindow: parseBugWindow(stored.bugWindow),
    buildRules: listOf(stored.buildRules).flatMap((rule) => parseBuildRule(rule) ?? []),
    manualBuilds: Object.fromEntries(
      Object.entries(manualBuilds).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      ),
    ),
    redactionKeys: listOf(stored.redactionKeys).filter((key) => typeof key === "string"),
    ticketTemplates: templates.length > 0 ? templates : [DEFAULT_TEMPLATE],
    lastTemplateId: typeof stored.lastTemplateId === "string" ? stored.lastTemplateId : null,
    extraInstructions: isTextUpTo(stored.extraInstructions, MAX_INSTRUCTIONS_LENGTH)
      ? stored.extraInstructions
      : "",
    savedScripts: listOf(stored.savedScripts).flatMap((saved) => parseSavedScript(saved) ?? []),
  };
}

import type Protocol from "devtools-protocol";
import type { EventDraft } from "../model/draft";
import type { ConsoleLevel } from "../model/events";
import { createKeyClassifier } from "../redaction/rules";
import { remoteObjectText } from "./remote-object";

type ConsoleDraft = Extract<EventDraft, { type: "console" }>;
type ConsoleCall = Protocol.Runtime.ConsoleAPICalledEvent;
type RemoteObject = Protocol.Runtime.RemoteObject;

const LEVELS: Partial<Record<ConsoleCall["type"], ConsoleLevel>> = {
  debug: "debug",
  info: "info",
  warning: "warning",
  error: "error",
  assert: "error",
};
const LOG_LEVELS: Record<Protocol.Log.LogEntry["level"], ConsoleLevel> = {
  verbose: "debug",
  info: "info",
  warning: "warning",
  error: "error",
};
const WITHOUT_CONTENT = new Set<ConsoleCall["type"]>([
  "clear",
  "endGroup",
  "profile",
  "profileEnd",
]);
const WITH_STACK = new Set<ConsoleCall["type"]>(["warning", "error", "assert", "trace"]);
const SPECIFIER = /%([sdifoOc%])/g;
const LABEL = /^(\S{2,64}?)([:=]?)$/;
const STACK_START = /\n\s+at /;

const isSensitiveLabel = createKeyClassifier();

function stackText(stack: Protocol.Runtime.StackTrace | undefined): string | undefined {
  if (!stack || stack.callFrames.length === 0) return undefined;
  return stack.callFrames
    .map(({ functionName, url, lineNumber, columnNumber }) => {
      const position = `${url}:${String(lineNumber + 1)}:${String(columnNumber + 1)}`;
      return `    at ${functionName || "(anonymous)"} (${position})`;
    })
    .join("\n");
}

function substituted(specifier: string, argument: RemoteObject): string {
  if (specifier === "c") return "";
  const text = remoteObjectText(argument);
  if (specifier === "d" || specifier === "i") return String(Number.parseInt(text, 10));
  if (specifier === "f") return String(Number.parseFloat(text));
  return text;
}

function formatted(args: RemoteObject[]): { message: string | null; rest: RemoteObject[] } {
  const [template, ...rest] = args;
  if (template?.type !== "string") return { message: null, rest: args };
  if (rest.length === 0) return { message: String(template.value), rest };
  const message = String(template.value).replace(SPECIFIER, (found, specifier: string) => {
    if (specifier === "%") return "%";
    const argument = rest.shift();
    return argument ? substituted(specifier, argument) : found;
  });
  return { message, rest };
}

function argumentsText(args: RemoteObject[]): string {
  const { message, rest } = formatted(args);
  let previous = message;
  let text = message ?? "";
  for (const argument of rest) {
    const value = remoteObjectText(argument);
    const [, label, separator] = LABEL.exec(previous ?? "") ?? [];
    if (label !== undefined && isSensitiveLabel(label)) {
      text += `${separator ? "" : ":"} ${argument.type === "string" ? JSON.stringify(value) : value}`;
    } else {
      text += previous === null ? value : ` ${value}`;
    }
    previous = value;
  }
  return text;
}

export function consoleCallDraft(call: ConsoleCall): ConsoleDraft | null {
  if (WITHOUT_CONTENT.has(call.type)) return null;
  const text = argumentsText(call.args);
  const stack = WITH_STACK.has(call.type) ? stackText(call.stackTrace) : undefined;
  return {
    type: "console",
    at: call.timestamp,
    level: LEVELS[call.type] ?? "log",
    text: call.type === "assert" ? `Assertion failed: ${text}` : text,
    ...(stack !== undefined && { stack }),
  };
}

export function exceptionDraft({
  timestamp,
  exceptionDetails: { text: prefix, exception, stackTrace, url, lineNumber, columnNumber },
}: Protocol.Runtime.ExceptionThrownEvent): ConsoleDraft {
  const description = exception ? remoteObjectText(exception) : "";
  const stackStart = description.search(STACK_START);
  const message = stackStart === -1 ? description : description.slice(0, stackStart);
  const position = url && `    at ${url}:${String(lineNumber + 1)}:${String(columnNumber + 1)}`;
  const stack =
    stackStart === -1
      ? (stackText(stackTrace) ?? position)
      : description.slice(stackStart).replace(/^\n/, "");
  return {
    type: "console",
    at: timestamp,
    level: "error",
    text: `${prefix} ${message}`.trim(),
    ...(stack && { stack }),
  };
}

export function logEntryDraft({ entry }: Protocol.Log.EntryAddedEvent): ConsoleDraft {
  const stack = stackText(entry.stackTrace);
  return {
    type: "console",
    at: entry.timestamp,
    level: LOG_LEVELS[entry.level],
    text: entry.url ? `${entry.text} ${entry.url}` : entry.text,
    ...(stack !== undefined && { stack }),
  };
}

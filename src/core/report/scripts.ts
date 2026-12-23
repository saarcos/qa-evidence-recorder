import type { Bug } from "../model/bug";
import type { ScriptEvent, SessionEvent } from "../model/events";
import { elapsedTime } from "./elapsed-time";
import { codeBlock, codeSpan } from "./markdown";
import { numberedSlug } from "./file-names";

export const MAX_SHOWN_RESULT_LENGTH = 500;
export const ADDED_MANUALLY = "Added manually";

export interface ScriptFile {
  file: string;
  text: string;
}

export const bugScripts = (
  events: readonly SessionEvent[],
  { scriptIds }: Pick<Bug, "scriptIds">,
): ScriptEvent[] =>
  events
    .filter((event) => event.type === "script")
    .filter(({ id }) => scriptIds.includes(id))
    .toSorted((a, b) => a.at - b.at || a.seq - b.seq);

export const scriptName = ({ name }: ScriptEvent, index: number) =>
  name ?? `Script ${String(index + 1)}`;

const outcomeOf = ({ result, error }: ScriptEvent) =>
  error === undefined
    ? { title: "Result", text: result ?? "Not provided" }
    : { title: "Error", text: error };

const shortened = (text: string) =>
  text.length > MAX_SHOWN_RESULT_LENGTH ? `${text.slice(0, MAX_SHOWN_RESULT_LENGTH)}…` : text;

function context({ at, durationMs, origin }: ScriptEvent, startedAt: number): string {
  const duration = durationMs === undefined ? "" : ` (${String(Math.round(durationMs))} ms)`;
  return `at ${elapsedTime(at - startedAt)}${duration}${origin === "manual" ? `. ${ADDED_MANUALLY}` : ""}`;
}

export function scriptsMarkdown(scripts: readonly ScriptEvent[], startedAt: number): string | null {
  if (scripts.length === 0) return null;
  return scripts
    .flatMap((script, index) => {
      const { title, text } = outcomeOf(script);
      return [
        `${String(index + 1)}\\. ${codeSpan(scriptName(script, index))} ${context(script, startedAt)}`,
        codeBlock([script.code], "js"),
        `${title}:`,
        codeBlock([shortened(text)]),
      ];
    })
    .join("\n\n");
}

export function scriptsText(scripts: readonly ScriptEvent[], startedAt: number): string | null {
  if (scripts.length === 0) return null;
  return scripts
    .map((script, index) => {
      const { title, text } = outcomeOf(script);
      return [
        `${String(index + 1)}. ${scriptName(script, index)} ${context(script, startedAt)}`,
        "Code:",
        script.code,
        `${title}:`,
        shortened(text),
      ].join("\n");
    })
    .join("\n\n");
}

export const scriptFiles = (scripts: readonly ScriptEvent[]): ScriptFile[] =>
  scripts.flatMap((script, index) => {
    const path = `scripts/${numberedSlug(script.name ?? "script", index, "script")}`;
    const outcome = script.error ?? script.result;
    return [
      { file: `${path}.js`, text: `${script.code}\n` },
      ...(outcome === undefined
        ? []
        : [
            {
              file: `${path}.${script.error === undefined ? "result" : "error"}.txt`,
              text: `${outcome}\n`,
            },
          ]),
    ];
  });

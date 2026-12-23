import type { ScriptEvent } from "@/core/model/events";
import { ADDED_MANUALLY, scriptName } from "@/core/report/scripts";
import { ConfirmDelete } from "../components/ConfirmDelete";

export interface ScriptActions {
  busy: boolean;
  remove: (scriptId: string) => void;
}

interface ScriptItemProps {
  script: ScriptEvent;
  index: number;
  time: string;
  actions?: ScriptActions;
}

export function ScriptItem({ script, index, time, actions }: ScriptItemProps) {
  const { id, code, origin, result, error, durationMs } = script;
  const name = scriptName(script, index);
  const facts = [
    origin === "manual" ? ADDED_MANUALLY : "Script",
    ...(durationMs === undefined ? [] : [`${String(Math.round(durationMs))} ms`]),
    ...(error === undefined ? [] : ["Failed"]),
  ];
  const outcome = error ?? result;

  return (
    <>
      <span className="time">{time}</span>
      <div className="grow">
        <span>{name}</span>
        <small>{facts.join(" · ")}</small>
        <details>
          <summary aria-label={`Code and result of ${name}`}>Code and result</summary>
          <pre className="script-output">{code}</pre>
          {outcome !== undefined && (
            <pre className={error === undefined ? "script-output" : "script-output failed"}>
              {outcome}
            </pre>
          )}
        </details>
      </div>
      {actions && (
        <ConfirmDelete
          subject={name}
          consequence="The script will be removed from the evidence and from its bugs."
          busy={actions.busy}
          onConfirm={() => {
            actions.remove(id);
          }}
        />
      )}
    </>
  );
}

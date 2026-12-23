import { useState } from "react";
import type { ScriptEvent } from "@/core/model/events";
import type { ManualScript, SavedScript } from "@/core/model/script";
import type { Session } from "@/core/model/session";
import { elapsedTime } from "@/core/report/elapsed-time";
import { ManualScriptForm } from "./ManualScriptForm";
import { ScriptEditor } from "./ScriptEditor";
import { ScriptItem } from "./ScriptItem";
import type { ScriptEditorState } from "./use-script-editor";

interface ScriptsPanelProps {
  session: Session;
  scripts: ScriptEvent[];
  editor: ScriptEditorState;
  saved: SavedScript[];
  busy: boolean;
  onSaveScripts: (scripts: SavedScript[]) => void;
  onAdd: (script: ManualScript) => Promise<boolean>;
}

export function ScriptsPanel({
  session,
  scripts,
  editor,
  saved,
  busy,
  onSaveScripts,
  onAdd,
}: ScriptsPanelProps) {
  const [addingSince, setAddingSince] = useState<number | null>(null);
  const { status, startedAt } = session;
  const inOrder = scripts.toSorted((a, b) => a.at - b.at || a.seq - b.seq);

  return (
    <details
      className="scripts"
      open={editor.isOpen}
      onToggle={(event) => {
        if (event.target === event.currentTarget) editor.toggle(event.currentTarget.open);
      }}
    >
      <summary>Console scripts</summary>
      <div className="scripts-content">
        {status === "recording" && (
          <ScriptEditor editor={editor} saved={saved} onSaveScripts={onSaveScripts} />
        )}
        {status !== "stopped" && inOrder.length > 0 && (
          <div>
            <h3>Used in this session</h3>
            <ul className="card rows" aria-label="Used scripts">
              {inOrder.map((script, index) => (
                <li key={script.id}>
                  <ScriptItem
                    script={script}
                    index={index}
                    time={elapsedTime(script.at - startedAt)}
                  />
                </li>
              ))}
            </ul>
          </div>
        )}
        {addingSince === null ? (
          <button
            type="button"
            className="secondary"
            onClick={() => {
              setAddingSince(Date.now());
            }}
          >
            Add one from DevTools
          </button>
        ) : (
          <ManualScriptForm
            session={session}
            openedAt={addingSince}
            busy={busy}
            onAdd={onAdd}
            onClose={() => {
              setAddingSince(null);
            }}
          />
        )}
      </div>
    </details>
  );
}

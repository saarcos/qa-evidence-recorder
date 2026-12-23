import type { SubmitEvent } from "react";
import { MAX_SCRIPT_LENGTH, MAX_SCRIPT_NAME_LENGTH, type SavedScript } from "@/core/model/script";
import { ConfirmDelete } from "../components/ConfirmDelete";
import type { ScriptEditorState } from "./use-script-editor";

interface ScriptEditorProps {
  editor: ScriptEditorState;
  saved: SavedScript[];
  onSaveScripts: (scripts: SavedScript[]) => void;
}

export function ScriptEditor({ editor, saved, onSaveScripts }: ScriptEditorProps) {
  const { draft, running, problem, change, run } = editor;
  const name = draft.name.trim();
  const isEmpty = draft.code.trim() === "";
  const existing = saved.find((script) => script.name === name);

  function submit(event: SubmitEvent): void {
    event.preventDefault();
    void run();
  }

  function save(): void {
    const script = { id: existing?.id ?? crypto.randomUUID(), name, code: draft.code };
    onSaveScripts(
      existing ? saved.map((known) => (known === existing ? script : known)) : [...saved, script],
    );
  }

  return (
    <>
      <form className="fields" aria-label="Run a script" onSubmit={submit}>
        <p className="hint">
          Runs in the recorded page, like the DevTools console, so it can change real data. Secrets
          with a known name are hidden in the evidence. A result that is only the value of a token
          is not recognized.
        </p>
        <label>
          Script
          <textarea
            className="code"
            rows={5}
            value={draft.code}
            maxLength={MAX_SCRIPT_LENGTH}
            spellCheck={false}
            placeholder={'localStorage.getItem("cart")'}
            onChange={(event) => {
              change({ code: event.target.value });
            }}
          />
        </label>
        <label>
          Script name (optional)
          <input
            value={draft.name}
            maxLength={MAX_SCRIPT_NAME_LENGTH}
            placeholder="set-expired-card"
            onChange={(event) => {
              change({ name: event.target.value });
            }}
          />
        </label>
        {problem !== null && (
          <p role="alert" className="error">
            {problem}
          </p>
        )}
        <div className="actions">
          <button
            type="button"
            className="secondary"
            disabled={isEmpty || name === "" || existing?.code === draft.code}
            onClick={save}
          >
            {existing ? "Update saved" : "Save for later"}
          </button>
          <button type="submit" disabled={isEmpty || running}>
            {running ? "Running…" : "Run"}
          </button>
        </div>
      </form>
      {saved.length > 0 && (
        <div>
          <h3>Saved scripts</h3>
          <ul className="card rows" aria-label="Saved scripts">
            {saved.map((script) => (
              <li key={script.id}>
                <strong className="grow">{script.name}</strong>
                <button
                  type="button"
                  className="secondary small"
                  aria-label={`Use ${script.name}`}
                  onClick={() => {
                    change({ code: script.code, name: script.name });
                  }}
                >
                  Use
                </button>
                <ConfirmDelete
                  subject={`saved script ${script.name}`}
                  consequence="The saved script will be deleted. Sessions that used it keep their copy."
                  busy={false}
                  onConfirm={() => {
                    onSaveScripts(saved.filter(({ id }) => id !== script.id));
                  }}
                />
              </li>
            ))}
          </ul>
          <p className="hint">
            Saved scripts are kept exactly as written. Do not save passwords or tokens in them.
          </p>
        </div>
      )}
    </>
  );
}

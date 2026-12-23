import { useState, type SubmitEvent } from "react";
import {
  MAX_RESULT_LENGTH,
  MAX_SCRIPT_LENGTH,
  MAX_SCRIPT_NAME_LENGTH,
  timeWithin,
  type ManualScript,
} from "@/core/model/script";
import type { Session } from "@/core/model/session";
import { localTime } from "@/core/report/file-names";
import { errorMessage } from "../session/messages";

interface ManualScriptFormProps {
  session: Session;
  openedAt: number;
  busy: boolean;
  onAdd: (script: ManualScript) => Promise<boolean>;
  onClose: () => void;
}

export function ManualScriptForm({
  session: { startedAt, endedAt },
  openedAt,
  busy,
  onAdd,
  onClose,
}: ManualScriptFormProps) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [result, setResult] = useState("");
  const [time, setTime] = useState(() => localTime(endedAt ?? openedAt));
  const [problem, setProblem] = useState<string | null>(null);

  function save(event: SubmitEvent): void {
    event.preventDefault();
    const at = timeWithin(time, startedAt, endedAt ?? Date.now());
    if (at === null) {
      setProblem(errorMessage({ type: "script-outside-session" }));
      return;
    }
    setProblem(null);
    void onAdd({
      code,
      at,
      ...(name.trim() !== "" && { name: name.trim() }),
      ...(result.trim() !== "" && { result }),
    }).then((added) => {
      if (added) onClose();
    });
  }

  return (
    <form className="fields" aria-label="Add a script from DevTools" onSubmit={save}>
      <label>
        Script you ran
        <textarea
          className="code"
          rows={4}
          value={code}
          maxLength={MAX_SCRIPT_LENGTH}
          spellCheck={false}
          required
          onChange={(event) => {
            setCode(event.target.value);
          }}
        />
      </label>
      <label>
        Name (optional)
        <input
          value={name}
          maxLength={MAX_SCRIPT_NAME_LENGTH}
          onChange={(event) => {
            setName(event.target.value);
          }}
        />
      </label>
      <label>
        Result (optional)
        <textarea
          className="code"
          rows={2}
          value={result}
          maxLength={MAX_RESULT_LENGTH}
          spellCheck={false}
          onChange={(event) => {
            setResult(event.target.value);
          }}
        />
      </label>
      <label>
        Time you ran it
        <input
          type="time"
          step={1}
          value={time}
          required
          onChange={(event) => {
            setTime(event.target.value);
          }}
        />
      </label>
      {problem !== null && (
        <p role="alert" className="error">
          {problem}
        </p>
      )}
      <div className="actions">
        <button type="button" className="secondary" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" disabled={busy || code.trim() === ""}>
          Add script
        </button>
      </div>
    </form>
  );
}

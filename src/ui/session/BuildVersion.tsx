import { useState, type SubmitEvent } from "react";
import type { Build, Session } from "@/core/model/session";
import { MAX_BUILD_LENGTH } from "@/core/normalize/build";
import { environmentText } from "@/core/report/environment-text";

interface BuildVersionProps {
  session: Session;
  suggestion: string | undefined;
  busy: boolean;
  onSave: (value: string) => void;
}

const ORIGINS: Record<Build["source"], string> = {
  rule: "Read with your rule for this site.",
  meta: "Read from the page.",
  manual: "Entered by you.",
  none: "",
};

export function BuildVersion({ session, suggestion, busy, onSave }: BuildVersionProps) {
  const { build, environment } = session;
  const [draft, setDraft] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  const value = draft ?? build.value ?? suggestion ?? "";
  const isSuggestion = build.value === null && suggestion !== undefined && value === suggestion;
  const showsForm = build.source === "none" || editing;

  function save(event: SubmitEvent): void {
    event.preventDefault();
    onSave(value.trim());
    setDraft(null);
    setEditing(false);
  }

  return (
    <section className="card tested" aria-labelledby="tested-title">
      <h2 id="tested-title">Tested version</h2>
      <p>
        <strong>{build.value ?? "Not detected"}</strong> {ORIGINS[build.source]}
      </p>
      {showsForm && (
        <form className="fields" onSubmit={save}>
          <label>
            Version
            <input
              value={value}
              maxLength={MAX_BUILD_LENGTH}
              required={build.source === "none"}
              onChange={(event) => {
                setDraft(event.target.value);
              }}
            />
          </label>
          {isSuggestion && (
            <p className="hint">
              You used this version last time on {session.site}. Confirm it only if it is still the
              same.
            </p>
          )}
          <button type="submit" className="secondary" disabled={busy}>
            {isSuggestion ? "Confirm version" : "Save version"}
          </button>
        </form>
      )}
      {build.source === "manual" && !editing && (
        <button
          type="button"
          className="secondary"
          onClick={() => {
            setEditing(true);
          }}
        >
          Change version
        </button>
      )}
      <p className="hint">{environmentText(environment)}</p>
    </section>
  );
}

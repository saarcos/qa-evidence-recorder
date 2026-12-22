import { useState, type SubmitEvent } from "react";
import { createKeyClassifier, isUsableKey } from "@/core/redaction/rules";

interface RedactionKeysProps {
  keys: readonly string[];
  onChange: (keys: string[]) => void;
}

function problemWith(key: string, keys: readonly string[]): string | null {
  if (!isUsableKey(key))
    return "Write a name with letters from a to z or numbers, such as customer_id.";
  if (createKeyClassifier(keys)(key) === "permanent") return `"${key}" is already hidden.`;
  return null;
}

export function RedactionKeys({ keys, onChange }: RedactionKeysProps) {
  const [draft, setDraft] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  function add(event: SubmitEvent): void {
    event.preventDefault();
    const key = draft.trim();
    const found = problemWith(key, keys);
    setProblem(found);
    if (found !== null) return;
    onChange([...keys, key]);
    setDraft("");
  }

  return (
    <section aria-labelledby="redaction-keys-title">
      <h3 id="redaction-keys-title">Hidden fields</h3>
      <p className="hint">
        Passwords and tokens are always hidden. Add other field names whose value must not be saved.
        They also apply when you export earlier sessions.
      </p>
      <ul className="entries">
        {keys.map((key) => (
          <li key={key}>
            <code>{key}</code>
            <button
              type="button"
              className="secondary"
              aria-label={`Remove ${key}`}
              onClick={() => {
                onChange(keys.filter((kept) => kept !== key));
              }}
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      <form className="fields" onSubmit={add}>
        <label>
          Field name
          <input
            required
            value={draft}
            placeholder="customer_id"
            onChange={(event) => {
              setDraft(event.target.value);
            }}
          />
        </label>
        {problem !== null && (
          <p role="alert" className="error">
            {problem}
          </p>
        )}
        <button type="submit">Hide this field</button>
      </form>
    </section>
  );
}

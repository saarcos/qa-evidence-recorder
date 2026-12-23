import { useState, type SubmitEvent } from "react";
import { MAX_INSTRUCTIONS_LENGTH } from "@/core/model/settings";

interface PromptInstructionsProps {
  saved: string;
  onChange: (extraInstructions: string) => void;
}

export function PromptInstructions({ saved, onChange }: PromptInstructionsProps) {
  const [draft, setDraft] = useState(saved);

  function save(event: SubmitEvent): void {
    event.preventDefault();
    const instructions = draft.trim();
    setDraft(instructions);
    onChange(instructions);
  }

  return (
    <section aria-labelledby="instructions-title">
      <h2 id="instructions-title">AI prompt</h2>
      <p className="hint">
        Added to the prompt of every bug and to prompt.md in the export. Do not write passwords or
        tokens here.
      </p>
      <form className="fields" onSubmit={save}>
        <label>
          Extra instructions
          <textarea
            rows={5}
            value={draft}
            maxLength={MAX_INSTRUCTIONS_LENGTH}
            placeholder="Show me the ticket first. When I approve it, create it as a Bug in the Shop project of Azure DevOps."
            onChange={(event) => {
              setDraft(event.target.value);
            }}
          />
        </label>
        <button type="submit" disabled={draft.trim() === saved}>
          Save instructions
        </button>
      </form>
    </section>
  );
}

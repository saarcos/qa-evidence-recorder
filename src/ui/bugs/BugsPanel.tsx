import { useState } from "react";
import type { Bug, BugDetails, Screenshot } from "@/core/model/bug";
import { BugForm } from "./BugForm";
import { captureNote, markedTime } from "./bug-text";

interface BugsPanelProps {
  bugs: Bug[];
  busy: boolean;
  screenshot: (screenshotId: string) => Promise<Screenshot | null>;
  onSave: (bug: Bug, details: BugDetails) => void;
}

export function BugsPanel({ bugs, busy, screenshot, onSave }: BugsPanelProps) {
  const [chosenId, setChosenId] = useState<string | null>(null);
  const numbered = bugs.map((bug, index) => ({ bug, number: index + 1 }));
  const untitled = numbered.filter(({ bug }) => bug.status === "draft");
  const saved = numbered.filter(({ bug }) => bug.status === "ready");
  const open = untitled.find(({ bug }) => bug.id === chosenId) ?? untitled[0];
  const waiting = untitled.filter((candidate) => candidate !== open);

  return (
    <section className="bugs" aria-labelledby="bugs-title">
      <h3 id="bugs-title">Bugs</h3>
      {untitled.map(({ bug, number }) => (
        <BugForm
          key={bug.id}
          bug={bug}
          number={number}
          hidden={bug !== open?.bug}
          busy={busy}
          screenshot={screenshot}
          onSave={(details) => {
            onSave(bug, details);
          }}
        />
      ))}
      {waiting.length > 0 && (
        <>
          <p className="hint">Waiting for a title:</p>
          <ul className="entries" aria-label="Bugs without a title">
            {waiting.map(({ bug, number }) => (
              <li key={bug.id}>
                <span>
                  Bug {number}, marked at {markedTime(bug)}
                </span>
                <button
                  type="button"
                  className="secondary"
                  aria-label={`Add a title to bug ${String(number)}`}
                  onClick={() => {
                    setChosenId(bug.id);
                  }}
                >
                  Add title
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {saved.length > 0 && (
        <ul className="entries" aria-label="Saved bugs">
          {saved.map(({ bug, number }) => (
            <li key={bug.id}>
              <span>
                {number}. {bug.title}
                {bug.capture !== "taken" && <small> {captureNote(bug)}</small>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

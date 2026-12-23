import type { BugActions, NumberedBug } from "./bug-actions";
import { BugCard } from "./BugCard";
import { BugItem } from "./BugItem";

interface BugsPanelProps {
  title: string;
  bugs: NumberedBug[];
  actions: BugActions;
  onDescribe: (bugId: string) => void;
}

export function BugsPanel({ title, bugs, actions, onDescribe }: BugsPanelProps) {
  if (bugs.length === 0) return null;
  return (
    <section aria-labelledby="bugs-title">
      <h2 id="bugs-title">{title}</h2>
      <ul className="card rows" aria-label={title}>
        {bugs.map(({ bug, number }) => (
          <li key={bug.id}>
            {bug.status === "draft" ? (
              <BugCard
                bug={bug}
                number={number}
                actions={actions}
                onEdit={() => {
                  onDescribe(bug.id);
                }}
              />
            ) : (
              <BugItem bug={bug} number={number} actions={actions} />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

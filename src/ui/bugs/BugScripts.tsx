import type { Bug } from "@/core/model/bug";
import { scriptName } from "@/core/report/scripts";
import { clockTime } from "../clock-time";
import type { BugActions } from "./bug-actions";

interface BugScriptsProps {
  bug: Bug;
  actions: BugActions;
}

export function BugScripts({ bug, actions: { busy, scripts, linkScript } }: BugScriptsProps) {
  const earlier = scripts
    .toSorted((a, b) => a.at - b.at || a.seq - b.seq)
    .map((script, index) => ({ script, name: scriptName(script, index) }))
    .filter(({ script }) => script.at <= bug.markedAt);
  if (earlier.length === 0) return null;
  return (
    <fieldset className="bug-scripts">
      <legend>Scripts included in the ticket</legend>
      {earlier.map(({ script, name }) => (
        <label key={script.id}>
          <input
            type="checkbox"
            checked={bug.scriptIds.includes(script.id)}
            disabled={busy}
            onChange={(event) => {
              linkScript(bug, script.id, event.target.checked);
            }}
          />
          {name} ({clockTime(script.at)})
        </label>
      ))}
    </fieldset>
  );
}

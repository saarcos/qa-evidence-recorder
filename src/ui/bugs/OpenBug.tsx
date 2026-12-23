import type { BugActions, NumberedBug } from "./bug-actions";
import { BugForm } from "./BugForm";
import { BugsPanel } from "./BugsPanel";

interface OpenBugProps {
  open: NumberedBug;
  waiting: NumberedBug[];
  actions: BugActions;
  onDescribe: (bugId: string) => void;
  onFinishLater: () => void;
}

export function OpenBug({ open, waiting, actions, onDescribe, onFinishLater }: OpenBugProps) {
  return (
    <>
      <BugForm
        key={open.bug.id}
        bug={open.bug}
        number={open.number}
        actions={actions}
        leaveLabel="Finish later"
        onSaved={() => undefined}
        onLeave={onFinishLater}
      />
      <BugsPanel
        title="Waiting for a title"
        bugs={waiting}
        actions={actions}
        onDescribe={onDescribe}
      />
    </>
  );
}

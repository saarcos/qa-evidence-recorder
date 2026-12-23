import { useState } from "react";
import type { BugActions, NumberedBug } from "./bug-actions";
import { BugCard } from "./BugCard";
import { BugForm } from "./BugForm";

interface BugItemProps extends NumberedBug {
  actions: BugActions;
}

export function BugItem({ bug, number, actions }: BugItemProps) {
  const [editing, setEditing] = useState(false);
  const close = () => {
    setEditing(false);
  };

  if (!editing) {
    return (
      <BugCard
        bug={bug}
        number={number}
        actions={actions}
        onEdit={() => {
          setEditing(true);
        }}
      />
    );
  }
  return (
    <BugForm
      bug={bug}
      number={number}
      actions={actions}
      leaveLabel="Cancel"
      onSaved={close}
      onLeave={() => {
        actions.drafts.discard(bug);
        close();
      }}
    />
  );
}

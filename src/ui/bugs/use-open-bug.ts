import { useState } from "react";
import type { NumberedBug } from "./bug-actions";

export interface OpenBugChoice {
  open: NumberedBug | undefined;
  waiting: NumberedBug[];
  choose: (bugId: string) => void;
  postpone: () => void;
}

export function useOpenBug(bugs: NumberedBug[]): OpenBugChoice {
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [postponedIds, setPostponedIds] = useState<readonly string[]>([]);
  const untitled = bugs.filter(({ bug }) => bug.status === "draft");
  const open =
    untitled.find(({ bug }) => bug.id === chosenId) ??
    untitled.find(({ bug }) => !postponedIds.includes(bug.id));

  return {
    open,
    waiting: untitled.filter((candidate) => candidate !== open),
    choose: setChosenId,
    postpone: () => {
      if (open) setPostponedIds([...postponedIds, open.bug.id]);
      setChosenId(null);
    },
  };
}

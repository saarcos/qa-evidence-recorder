import { useState } from "react";
import type { Bug, BugDetails } from "@/core/model/bug";

export interface BugDrafts {
  of: (bug: Bug) => BugDetails;
  change: (bug: Bug, changes: Partial<BugDetails>) => void;
  discard: (bug: Bug) => void;
}

export function useBugDrafts(): BugDrafts {
  const [written, setWritten] = useState<Record<string, BugDetails>>({});

  return {
    of: (bug) => written[bug.id] ?? bug,
    change: (bug, changes) => {
      setWritten((current) => ({
        ...current,
        [bug.id]: { ...(current[bug.id] ?? bug), ...changes },
      }));
    },
    discard: ({ id }) => {
      setWritten((current) =>
        Object.fromEntries(Object.entries(current).filter(([bugId]) => bugId !== id)),
      );
    },
  };
}

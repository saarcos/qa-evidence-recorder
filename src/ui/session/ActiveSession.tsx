import type { ReactNode } from "react";
import type { RecentActions, SessionCounters } from "@/application/ports";
import { Counters } from "./Counters";
import { RecentSteps } from "./RecentSteps";

interface ActiveSessionProps {
  counters: SessionCounters;
  actions: RecentActions;
  shortcut: string | null | undefined;
  children: ReactNode;
}

const shortcutText = (shortcut: string | null) =>
  shortcut === null
    ? "Mark bug has no keyboard shortcut. Set one in chrome://extensions/shortcuts."
    : `Mark bug from the page with ${shortcut}.`;

export function ActiveSession({ counters, actions, shortcut, children }: ActiveSessionProps) {
  return (
    <>
      <Counters counters={counters} />
      {children}
      <RecentSteps actions={actions} />
      <p className="hint">
        {shortcut !== undefined && `${shortcutText(shortcut)} `}
        Only the tab where you started is recorded, even if you switch to another one.
      </p>
    </>
  );
}

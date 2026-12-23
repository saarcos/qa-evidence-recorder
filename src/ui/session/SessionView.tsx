import type { MonitorState } from "@/application/session-monitor";
import type { SessionStatus } from "@/core/model/session";
import { Counters } from "./Counters";
import { RecentSteps } from "./RecentSteps";
import { errorMessage } from "./messages";

export type SessionAction = "start" | "reconnect" | "stop" | "mark-bug" | "take-screenshot";

interface SessionViewProps {
  state: MonitorState;
  busy: boolean;
  shortcut: string | null | undefined;
  onAction: (action: SessionAction) => void;
}

const HEADINGS: Record<SessionStatus, string> = {
  starting: "Connecting",
  recording: "Recording",
  interrupted: "Recording interrupted",
  stopped: "Session saved",
};

const HINTS: Record<SessionStatus, string> = {
  starting: "Connecting to the tab.",
  recording: "Only the tab where you started is recorded, even if you switch to another one.",
  interrupted:
    "The connection to the tab was lost, so nothing is being recorded. Reconnect uses the tab you are viewing now.",
  stopped: "The evidence is stored in this browser. Start records the tab you are viewing now.",
};

const ACTIONS: Record<SessionStatus, SessionAction[]> = {
  starting: [],
  recording: ["mark-bug", "take-screenshot", "stop"],
  interrupted: ["reconnect", "mark-bug", "stop"],
  stopped: ["start"],
};

const LABELS: Record<SessionAction, string> = {
  start: "Start",
  reconnect: "Reconnect",
  stop: "Stop",
  "mark-bug": "Mark bug",
  "take-screenshot": "Screenshot",
};

const timeOf = (epochMs: number) =>
  new Date(epochMs).toLocaleTimeString("en", { hour: "numeric", minute: "2-digit" });

const shortcutText = (shortcut: string | null) =>
  shortcut === null
    ? "Mark bug has no keyboard shortcut. Set one in chrome://extensions/shortcuts."
    : `Mark bug from the page with ${shortcut}.`;

export function SessionView({ state, busy, shortcut, onAction }: SessionViewProps) {
  const buttons = (actions: SessionAction[]) => (
    <div className="actions">
      {actions.map((action) => (
        <button
          key={action}
          type="button"
          className={action}
          disabled={busy}
          onClick={() => {
            onAction(action);
          }}
        >
          {LABELS[action]}
        </button>
      ))}
    </div>
  );

  switch (state.type) {
    case "loading":
      return <p>Loading…</p>;
    case "failed":
      return (
        <p role="alert" className="error">
          {errorMessage(state.error)}
        </p>
      );
    case "empty":
      return (
        <section>
          <h2>Ready to record</h2>
          <p>Open the page you want to test and press Start.</p>
          {buttons(["start"])}
        </section>
      );
    case "session": {
      const { screenshots } = state.counters;
      const { status, startedAt, endedAt } = state.session;
      return (
        <section>
          <h2 role="status" className={`status ${status}`}>
            {HEADINGS[status]}
          </h2>
          <p className="times">
            Started at {timeOf(startedAt)}
            {endedAt !== undefined && `, stopped at ${timeOf(endedAt)}`}
          </p>
          <Counters counters={state.counters} />
          <p>{HINTS[status]}</p>
          {state.session.uncapturedChannels.includes("cross-origin-iframe") && (
            <p role="note" className="warning">
              This session includes a page with embedded content from another site, such as a
              payment form. What happens inside it is not recorded.
            </p>
          )}
          {buttons(ACTIONS[status])}
          {shortcut !== undefined && ACTIONS[status].includes("mark-bug") && (
            <p className="hint">{shortcutText(shortcut)}</p>
          )}
          {screenshots > 0 && (
            <p>
              {screenshots === 1
                ? "1 screenshot saved"
                : `${String(screenshots)} screenshots saved`}
            </p>
          )}
          {status !== "stopped" && <RecentSteps actions={state.actions} />}
        </section>
      );
    }
  }
}

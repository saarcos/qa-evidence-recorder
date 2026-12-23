import type { Bug } from "@/core/model/bug";
import type { Session, SessionStatus } from "@/core/model/session";
import { recordedUntil, type TapeMarks } from "@/core/report/session-tape";
import { elapsedTime } from "@/core/report/elapsed-time";
import { shortTime } from "../clock-time";
import { Icon, type IconName } from "../components/Icon";
import { IconButton } from "../components/IconButton";
import { EventTape } from "./EventTape";
import { StatusMark } from "./StatusMark";
import { useNow } from "./use-now";

export type SessionAction = "start" | "reconnect" | "stop" | "mark-bug" | "take-screenshot";

interface SessionHeaderProps {
  session: Session;
  marks: TapeMarks;
  bugs: Bug[];
  screenshots: number;
  compact: boolean;
  busy: boolean;
  onAction: (action: SessionAction) => void;
  onSessions: () => void;
  onSettings: () => void;
}

const HEADINGS: Record<SessionStatus, string> = {
  starting: "Connecting",
  recording: "Recording",
  interrupted: "Recording interrupted",
  stopped: "Session saved",
};

const ACTIONS: Record<SessionStatus, SessionAction[]> = {
  starting: [],
  recording: ["mark-bug", "take-screenshot", "stop"],
  interrupted: ["reconnect", "mark-bug", "stop"],
  stopped: [],
};

const BUTTONS: Record<SessionAction, { label: string; icon?: IconName }> = {
  start: { label: "Start", icon: "record" },
  reconnect: { label: "Reconnect" },
  "mark-bug": { label: "Mark bug", icon: "flag" },
  "take-screenshot": { label: "Screenshot", icon: "camera" },
  stop: { label: "Stop", icon: "stop" },
};

export function SessionHeader({
  session,
  marks,
  bugs,
  screenshots,
  compact,
  busy,
  onAction,
  onSessions,
  onSettings,
}: SessionHeaderProps) {
  const { status, startedAt, endedAt, site } = session;
  const now = useNow(status === "recording" || status === "interrupted");
  const elapsed = elapsedTime(recordedUntil(session, marks, now) - startedAt);
  const actions = ACTIONS[status];

  return (
    <>
      <header className="status-bar" data-status={status}>
        <StatusMark status={status} />
        <h1>
          <span role="status">{HEADINGS[status]}</span>
        </h1>
        {compact && (
          <span role="timer" className="small-timer">
            {elapsed}
          </span>
        )}
        {status === "stopped" && (
          <IconButton icon="sessions" label="Saved sessions" onClick={onSessions} />
        )}
        <IconButton icon="settings" label="Settings" onClick={onSettings} />
      </header>
      <div className="deck" data-status={status}>
        {!compact && (
          <>
            <div className="deck-time">
              <span role="timer" className={elapsed.length > 5 ? "timer long" : "timer"}>
                {elapsed}
              </span>
              <p>
                <strong>{site ?? "Unknown site"}</strong>
                Started at {shortTime(startedAt)}
                {endedAt !== undefined && (
                  <>
                    <br />
                    Stopped at {shortTime(endedAt)}
                  </>
                )}
              </p>
            </div>
            <EventTape
              marks={marks}
              bugs={bugs}
              span={{ start: startedAt, end: Math.max(endedAt ?? now, startedAt) }}
            />
          </>
        )}
        {status === "interrupted" && (
          <p>
            The connection to the tab was lost, so nothing is being recorded. Reconnect uses the tab
            you are viewing now.
          </p>
        )}
        {actions.length > 0 && (
          <div className="actions">
            {actions.map((action) => {
              const { label, icon } = BUTTONS[action];
              const iconOnly = action === "take-screenshot";
              return (
                <button
                  key={action}
                  type="button"
                  className={action}
                  aria-label={iconOnly ? label : undefined}
                  title={iconOnly ? label : undefined}
                  disabled={busy}
                  onClick={() => {
                    onAction(action);
                  }}
                >
                  {icon && <Icon name={icon} />}
                  {!iconOnly && label}
                </button>
              );
            })}
          </div>
        )}
        {status !== "stopped" && screenshots > 0 && (
          <p className="saved-screenshots">
            {screenshots === 1 ? "1 screenshot saved" : `${String(screenshots)} screenshots saved`}
          </p>
        )}
      </div>
    </>
  );
}

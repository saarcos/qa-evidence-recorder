import type { Session } from "@/core/model/session";
import { ConfirmDelete } from "../components/ConfirmDelete";

interface SessionListProps {
  sessions: Session[];
  shownId: string;
  busy: boolean;
  onOpen: (sessionId: string) => void;
  onDelete: (sessionId: string) => void;
}

const startTime = ({ startedAt }: Session) =>
  new Date(startedAt).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" });

export function SessionList({ sessions, shownId, busy, onOpen, onDelete }: SessionListProps) {
  return (
    <details className="settings">
      <summary>Saved sessions ({sessions.length})</summary>
      <ul className="entries" aria-label="Saved sessions">
        {sessions.map((session) => {
          const { id, site = "Unknown site" } = session;
          const started = startTime(session);
          const isShown = id === shownId;
          return (
            <li key={id} aria-current={isShown}>
              <span>
                {started}
                <br />
                {site}
              </span>
              {isShown ? (
                <small>Open now</small>
              ) : (
                <button
                  type="button"
                  className="secondary"
                  aria-label={`Open session from ${started}`}
                  disabled={busy}
                  onClick={() => {
                    onOpen(id);
                  }}
                >
                  Open
                </button>
              )}
              <ConfirmDelete
                subject={`session from ${started}`}
                consequence="Its steps, bugs, screenshots, console and network log will be deleted from this browser."
                busy={busy}
                onConfirm={() => {
                  onDelete(id);
                }}
              />
            </li>
          );
        })}
      </ul>
    </details>
  );
}

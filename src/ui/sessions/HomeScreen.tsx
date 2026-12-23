import type { Session } from "@/core/model/session";
import { ConfirmDelete } from "../components/ConfirmDelete";
import { Icon } from "../components/Icon";
import { IconButton } from "../components/IconButton";
import { StatusMark } from "../session/StatusMark";

interface HomeScreenProps {
  sessions: Session[];
  busy: boolean;
  onStart: () => void;
  onOpen: (sessionId: string) => void;
  onDelete: (sessionId: string) => void;
  onSettings: () => void;
}

const startTime = ({ startedAt }: Session) =>
  new Date(startedAt).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" });

export function HomeScreen({
  sessions,
  busy,
  onStart,
  onOpen,
  onDelete,
  onSettings,
}: HomeScreenProps) {
  return (
    <>
      <header className="status-bar" data-status="idle">
        <StatusMark status="idle" />
        <h1>Ready to record</h1>
        <IconButton icon="settings" label="Settings" onClick={onSettings} />
      </header>
      <div className="deck" data-status="idle">
        <p className="invitation">Open the page you want to test and press Start.</p>
        <div className="actions">
          <button type="button" className="start" disabled={busy} onClick={onStart}>
            <Icon name="record" />
            Start
          </button>
        </div>
      </div>
      {sessions.length > 0 && (
        <div className="content">
          <section aria-labelledby="sessions-title">
            <h2 id="sessions-title">Saved sessions ({sessions.length})</h2>
            <ul className="card rows" aria-label="Saved sessions">
              {sessions.map((session) => {
                const { id, site = "Unknown site" } = session;
                const started = startTime(session);
                return (
                  <li key={id}>
                    <div className="grow">
                      <strong>{site}</strong>
                      <small>{started}</small>
                    </div>
                    <button
                      type="button"
                      className="secondary small"
                      aria-label={`Open session from ${started}`}
                      disabled={busy}
                      onClick={() => {
                        onOpen(id);
                      }}
                    >
                      Open
                    </button>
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
          </section>
        </div>
      )}
    </>
  );
}

import { useState, useSyncExternalStore } from "react";
import type { SessionExporter } from "@/application/export-session";
import type { SessionMonitor } from "@/application/session-monitor";
import type { CommandResult, SessionCommand } from "@/core/model/session-command";
import { ExportPanel } from "./export/ExportPanel";
import { errorMessage } from "./session/messages";
import { SessionView, type SessionAction } from "./session/SessionView";
import "./app.css";

export interface AppProps {
  monitor: SessionMonitor;
  send: (command: SessionCommand) => Promise<CommandResult>;
  activeTabId: () => Promise<number | null>;
  exporter: SessionExporter;
  download: (fileName: string, content: Uint8Array<ArrayBuffer>) => void;
}

export function App({ monitor, send, activeTabId, exporter, download }: AppProps) {
  const state = useSyncExternalStore(monitor.subscribe, monitor.current);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function commandFor(action: SessionAction): Promise<SessionCommand | null> {
    if (action === "stop") return { type: "stop" };
    const tabId = await activeTabId();
    return tabId === null ? null : { type: action, tabId };
  }

  async function run(action: SessionAction): Promise<string | null> {
    const command = await commandFor(action);
    if (!command) return "There is no tab to record in this window.";
    const result = await send(command);
    await monitor.refresh();
    return result.ok ? null : errorMessage(result.error);
  }

  async function handleAction(action: SessionAction): Promise<void> {
    setBusy(true);
    setProblem(null);
    try {
      setProblem(await run(action));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setProblem(errorMessage({ type: "unexpected", message }));
    } finally {
      setBusy(false);
    }
  }

  const saved = state.type === "session" && state.session.status === "stopped" && state.session;

  return (
    <main>
      <h1>QA Evidence Recorder</h1>
      {problem !== null && (
        <p role="alert" className="error">
          {problem}
        </p>
      )}
      <SessionView
        state={state}
        busy={busy}
        onAction={(action) => {
          void handleAction(action);
        }}
      />
      {saved && (
        <ExportPanel key={saved.id} sessionId={saved.id} exporter={exporter} download={download} />
      )}
    </main>
  );
}

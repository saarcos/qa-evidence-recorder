import { useState, useSyncExternalStore } from "react";
import type { SessionExporter } from "@/application/export-session";
import type { SettingsStore } from "@/application/ports";
import type { SessionMonitor } from "@/application/session-monitor";
import type { Session } from "@/core/model/session";
import type { CommandResult, SessionCommand } from "@/core/model/session-command";
import { ExportPanel } from "./export/ExportPanel";
import { errorMessage } from "./session/messages";
import { BuildVersion } from "./session/BuildVersion";
import { SessionView, type SessionAction } from "./session/SessionView";
import { SettingsPanel } from "./settings/SettingsPanel";
import { useSettings } from "./settings/use-settings";
import "./app.css";

export interface AppProps {
  monitor: SessionMonitor;
  send: (command: SessionCommand) => Promise<CommandResult>;
  activeTabId: () => Promise<number | null>;
  exporter: SessionExporter;
  settings: SettingsStore;
  download: (fileName: string, content: Uint8Array<ArrayBuffer>) => void;
}

export function App({ monitor, send, activeTabId, exporter, settings, download }: AppProps) {
  const state = useSyncExternalStore(monitor.subscribe, monitor.current);
  const editable = useSettings(settings);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function commandFor(action: SessionAction): Promise<SessionCommand | null> {
    if (action === "stop") return { type: "stop" };
    const tabId = await activeTabId();
    return tabId === null ? null : { type: action, tabId };
  }

  async function run(command: SessionCommand | null): Promise<string | null> {
    if (!command) return "There is no tab to record in this window.";
    const result = await send(command);
    await monitor.refresh();
    return result.ok ? null : errorMessage(result.error);
  }

  async function attempt(prepare: () => Promise<SessionCommand | null>): Promise<boolean> {
    setBusy(true);
    setProblem(null);
    try {
      const found = await run(await prepare());
      setProblem(found);
      return found === null;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setProblem(errorMessage({ type: "unexpected", message }));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function saveBuild({ id, site }: Session, value: string): Promise<void> {
    const saved = await attempt(() => Promise.resolve({ type: "set-build", sessionId: id, value }));
    if (!saved || site === undefined || value === "") return;
    const manualBuilds = { ...editable.settings?.manualBuilds, [site]: value };
    await editable.save({ manualBuilds });
  }

  const session = state.type === "session" ? state.session : null;
  const saved = session?.status === "stopped" && session;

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
          void attempt(() => commandFor(action));
        }}
      />
      {session && editable.settings && (
        <BuildVersion
          key={`version-${session.id}`}
          session={session}
          suggestion={editable.settings.manualBuilds[session.site ?? ""]}
          busy={busy}
          onSave={(value) => {
            void saveBuild(session, value);
          }}
        />
      )}
      {saved && (
        <ExportPanel
          key={`export-${saved.id}`}
          sessionId={saved.id}
          exporter={exporter}
          download={download}
        />
      )}
      <SettingsPanel editable={editable} currentSite={session?.site} />
    </main>
  );
}

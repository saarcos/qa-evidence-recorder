import { useEffect, useState, useSyncExternalStore } from "react";
import type { SessionExporter } from "@/application/export-session";
import type { SettingsStore } from "@/application/ports";
import type { SessionMonitor } from "@/application/session-monitor";
import type { Session } from "@/core/model/session";
import type { CommandResult, SessionCommand } from "@/core/model/session-command";
import type { Screenshot } from "@/core/model/bug";
import { BugsPanel } from "./bugs/BugsPanel";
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
  markBugShortcut: () => Promise<string | null>;
  screenshot: (screenshotId: string) => Promise<Screenshot | null>;
  download: (fileName: string, content: Uint8Array<ArrayBuffer>) => void;
}

export function App({
  monitor,
  send,
  activeTabId,
  exporter,
  settings,
  markBugShortcut,
  screenshot,
  download,
}: AppProps) {
  const state = useSyncExternalStore(monitor.subscribe, monitor.current);
  const editable = useSettings(settings);
  const [shortcut, setShortcut] = useState<string | null>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    void markBugShortcut().then(setShortcut);
  }, [markBugShortcut]);

  async function commandFor(action: SessionAction): Promise<SessionCommand | null> {
    if (action !== "start" && action !== "reconnect") return { type: action };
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
        shortcut={shortcut}
        onAction={(action) => {
          void attempt(() => commandFor(action));
        }}
      />
      {state.type === "session" && state.bugs.length > 0 && (
        <BugsPanel
          key={`bugs-${state.session.id}`}
          bugs={state.bugs}
          busy={busy}
          screenshot={screenshot}
          onSave={({ id, sessionId }, details) => {
            void attempt(() =>
              Promise.resolve({ type: "save-bug", sessionId, bugId: id, details }),
            );
          }}
        />
      )}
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
      {saved && state.type === "session" && (
        <ExportPanel
          key={`export-${saved.id}`}
          sessionId={saved.id}
          screenshots={state.counters.screenshots}
          exporter={exporter}
          download={download}
        />
      )}
      <SettingsPanel editable={editable} currentSite={session?.site} />
    </main>
  );
}

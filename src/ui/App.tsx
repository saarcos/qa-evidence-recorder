import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { SessionExporter } from "@/application/export-session";
import type { SettingsStore } from "@/application/ports";
import type { SessionMonitor } from "@/application/session-monitor";
import type { Session } from "@/core/model/session";
import type { CommandResult, SessionCommand } from "@/core/model/session-command";
import type { Screenshot } from "@/core/model/bug";
import { PromptPreview } from "./bugs/PromptPreview";
import { useBugDrafts } from "./bugs/use-bug-drafts";
import { ExportPanel } from "./export/ExportPanel";
import { errorMessage } from "./session/messages";
import type { SessionAction } from "./session/SessionHeader";
import { SessionScreen } from "./session/SessionScreen";
import { HomeScreen } from "./sessions/HomeScreen";
import { useScriptEditor } from "./scripts/use-script-editor";
import { SettingsPanel } from "./settings/SettingsPanel";
import { useSettings } from "./settings/use-settings";
import "./app.css";

type Screen = "session" | "home" | "export" | "prompt" | "settings";

export interface AppProps {
  monitor: SessionMonitor;
  send: (command: SessionCommand) => Promise<CommandResult>;
  activeTabId: () => Promise<number | null>;
  exporter: SessionExporter;
  settings: SettingsStore;
  markBugShortcut: () => Promise<string | null>;
  screenshot: (screenshotId: string) => Promise<Screenshot | null>;
  download: (fileName: string, content: Uint8Array<ArrayBuffer>) => void;
  copyText: (text: string) => Promise<void>;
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
  copyText,
}: AppProps) {
  const state = useSyncExternalStore(monitor.subscribe, monitor.current);
  const editable = useSettings(settings);
  const [shortcut, setShortcut] = useState<string | null>();
  const [chosenScreen, setChosenScreen] = useState<Screen>("session");
  const [previousScreen, setPreviousScreen] = useState<Screen>("session");
  const [promptBugId, setPromptBugId] = useState<string | null>(null);
  const drafts = useBugDrafts();
  const container = useRef<HTMLElement>(null);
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

  const change = (command: SessionCommand) => attempt(() => Promise.resolve(command));

  async function saveBuild({ id, site }: Session, value: string): Promise<void> {
    const saved = await change({ type: "set-build", sessionId: id, value });
    if (!saved || site === undefined || value === "") return;
    const manualBuilds = { ...editable.settings?.manualBuilds, [site]: value };
    await editable.save({ manualBuilds });
  }

  const scriptEditor = useScriptEditor(async (source) => {
    try {
      return await run({ type: "run-script", source });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return errorMessage({ type: "unexpected", message });
    }
  });

  function show(screen: Screen): void {
    setProblem(null);
    setPreviousScreen(chosenScreen);
    setChosenScreen(screen);
    container.current?.focus({ preventScroll: true });
    scrollTo(0, 0);
  }

  async function start(): Promise<void> {
    if (await attempt(() => commandFor("start"))) show("session");
  }

  async function open(sessionId: string): Promise<void> {
    await monitor.select(sessionId);
    show("session");
  }

  const shown = state.type === "session" ? state : null;
  const isStopped = shown?.session.status === "stopped";
  const openSettings = () => {
    show("settings");
  };

  function screen() {
    if (chosenScreen === "settings") {
      return (
        <SettingsPanel
          editable={editable}
          currentSite={shown?.session.site}
          onBack={() => {
            show(previousScreen);
          }}
        />
      );
    }
    if (state.type === "loading") return <p className="content">Loading…</p>;
    if (state.type === "failed") {
      return (
        <div className="content">
          <p role="alert" className="error">
            {errorMessage(state.error)}
          </p>
        </div>
      );
    }
    if (state.type === "empty" || (chosenScreen === "home" && isStopped)) {
      return (
        <HomeScreen
          sessions={state.type === "empty" ? [] : state.sessions}
          busy={busy}
          onStart={() => {
            void start();
          }}
          onOpen={(sessionId) => {
            void open(sessionId);
          }}
          onDelete={(sessionId) => {
            void change({ type: "delete-session", sessionId });
          }}
          onSettings={openSettings}
        />
      );
    }
    const { session, counters, bugs, actions } = state;
    if (chosenScreen === "export" && isStopped) {
      return (
        <ExportPanel
          key={session.id}
          session={session}
          counters={counters}
          bugs={bugs.length}
          steps={actions.total}
          exporter={exporter}
          editable={editable}
          download={download}
          onBack={() => {
            show("session");
          }}
        />
      );
    }
    const promptIndex = bugs.findIndex(({ id }) => id === promptBugId);
    const promptBug = bugs[promptIndex];
    if (chosenScreen === "prompt" && isStopped && promptBug) {
      return (
        <PromptPreview
          key={promptBug.id}
          bug={promptBug}
          number={promptIndex + 1}
          exporter={exporter}
          editable={editable}
          copyText={copyText}
          onBack={() => {
            show("session");
          }}
        />
      );
    }
    return (
      <SessionScreen
        key={session.id}
        state={state}
        suggestedBuild={editable.settings?.manualBuilds[session.site ?? ""]}
        settingsRead={editable.settings !== null}
        shortcut={shortcut}
        busy={busy}
        drafts={drafts}
        scriptEditor={scriptEditor}
        savedScripts={editable.settings?.savedScripts ?? []}
        onSaveScripts={(savedScripts) => {
          void editable.save({ savedScripts });
        }}
        screenshot={screenshot}
        change={change}
        onAction={(action) => {
          if (action === "start") void start();
          else void attempt(() => commandFor(action));
        }}
        onSaveBuild={(value) => {
          void saveBuild(session, value);
        }}
        onSessions={() => {
          show("home");
        }}
        onSettings={openSettings}
        onExport={() => {
          show("export");
        }}
        onPrompt={(bugId) => {
          setPromptBugId(bugId);
          show("prompt");
        }}
      />
    );
  }

  return (
    <main ref={container} tabIndex={-1}>
      {problem !== null && (
        <p role="alert" className="error problem">
          {problem}
        </p>
      )}
      {screen()}
    </main>
  );
}

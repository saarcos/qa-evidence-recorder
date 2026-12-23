import type { SessionMonitor } from "@/application/session-monitor";
import type { Screenshot } from "@/core/model/bug";
import type { SessionCommand } from "@/core/model/session-command";
import type { BugActions } from "../bugs/bug-actions";
import { BugsPanel } from "../bugs/BugsPanel";
import { OpenBug } from "../bugs/OpenBug";
import type { BugDrafts } from "../bugs/use-bug-drafts";
import { useOpenBug } from "../bugs/use-open-bug";
import { Icon } from "../components/Icon";
import { Notice } from "../components/Notice";
import { ScriptsPanel } from "../scripts/ScriptsPanel";
import type { ScriptEditorState } from "../scripts/use-script-editor";
import type { SavedScript } from "@/core/model/script";
import { Review } from "../review/Review";
import { ActiveSession } from "./ActiveSession";
import { BuildVersion } from "./BuildVersion";
import { SessionHeader, type SessionAction } from "./SessionHeader";

export type ShownSession = Extract<ReturnType<SessionMonitor["current"]>, { type: "session" }>;

interface SessionScreenProps {
  state: ShownSession;
  suggestedBuild: string | undefined;
  settingsRead: boolean;
  shortcut: string | null | undefined;
  busy: boolean;
  drafts: BugDrafts;
  scriptEditor: ScriptEditorState;
  savedScripts: SavedScript[];
  onSaveScripts: (scripts: SavedScript[]) => void;
  screenshot: (screenshotId: string) => Promise<Screenshot | null>;
  change: (command: SessionCommand) => Promise<boolean>;
  onAction: (action: SessionAction) => void;
  onSaveBuild: (value: string) => void;
  onSessions: () => void;
  onSettings: () => void;
  onExport: () => void;
  onPrompt: (bugId: string) => void;
}

export function SessionScreen({
  state,
  suggestedBuild,
  settingsRead,
  shortcut,
  busy,
  drafts,
  scriptEditor,
  savedScripts,
  onSaveScripts,
  screenshot,
  change,
  onAction,
  onSaveBuild,
  onSessions,
  onSettings,
  onExport,
  onPrompt,
}: SessionScreenProps) {
  const { session, counters, actions, scripts, screenshots, marks } = state;
  const sessionId = session.id;
  const isStopped = session.status === "stopped";
  const bugs = state.bugs.map((bug, index) => ({ bug, number: index + 1 }));
  const { open, waiting, choose, postpone } = useOpenBug(bugs);
  const untitled = bugs.filter(({ bug }) => bug.status === "draft").length;
  const describing = isStopped ? undefined : open;

  const bugActions: BugActions = {
    busy,
    drafts,
    screenshot,
    scripts,
    linkScript: ({ id }, scriptId, linked) => {
      void change({ type: "link-script", sessionId, bugId: id, scriptId, linked });
    },
    save: ({ id }, details) => change({ type: "save-bug", sessionId, bugId: id, details }),
    remove: ({ id }) => {
      void change({ type: "delete-bug", sessionId, bugId: id });
    },
    ...(isStopped && {
      openPrompt: ({ id }) => {
        onPrompt(id);
      },
    }),
  };

  const scriptsPanel = (
    <ScriptsPanel
      session={session}
      scripts={scripts}
      editor={scriptEditor}
      saved={savedScripts}
      busy={busy}
      onSaveScripts={onSaveScripts}
      onAdd={(script) => change({ type: "add-script", sessionId, script })}
    />
  );

  function describe(bugId: string): void {
    choose(bugId);
    scrollTo(0, 0);
  }

  return (
    <>
      <SessionHeader
        session={session}
        marks={marks}
        bugs={state.bugs}
        screenshots={counters.screenshots}
        compact={describing !== undefined}
        busy={busy}
        onAction={onAction}
        onSessions={onSessions}
        onSettings={onSettings}
      />
      <div className="content">
        {session.uncapturedChannels.includes("cross-origin-iframe") && (
          <Notice>
            This session includes a page with embedded content from another site, such as a payment
            form. What happens inside it is not recorded.
          </Notice>
        )}
        {describing && (
          <OpenBug
            open={describing}
            waiting={waiting}
            actions={bugActions}
            onDescribe={describe}
            onFinishLater={postpone}
          />
        )}
        {!isStopped && !describing && (
          <ActiveSession counters={counters} actions={actions} shortcut={shortcut}>
            <BugsPanel title="Bugs" bugs={bugs} actions={bugActions} onDescribe={describe} />
            {scriptsPanel}
          </ActiveSession>
        )}
        {isStopped && (
          <Review
            scripts={scripts}
            scriptActions={{
              busy,
              remove: (scriptId) => {
                void change({ type: "delete-script", sessionId, scriptId });
              },
            }}
            startedAt={session.startedAt}
            steps={actions.latest}
            bugs={bugs}
            screenshots={screenshots}
            bugActions={bugActions}
            stepActions={{
              busy,
              correct: (stepId, correction) =>
                change({ type: "correct-step", sessionId, stepId, correction }),
              remove: (stepId) => {
                void change({ type: "delete-step", sessionId, stepId });
              },
            }}
            screenshotActions={{
              busy,
              load: screenshot,
              remove: (screenshotId) => {
                void change({ type: "delete-screenshot", sessionId, screenshotId });
              },
            }}
          />
        )}
        {isStopped && scriptsPanel}
        {settingsRead && !describing && (
          <BuildVersion
            session={session}
            suggestion={suggestedBuild}
            busy={busy}
            onSave={onSaveBuild}
          />
        )}
      </div>
      {isStopped && (
        <footer>
          {untitled > 0 && (
            <Notice>
              {untitled === 1 ? "1 bug has no title." : `${String(untitled)} bugs have no title.`}{" "}
              Add a title or delete the bug before exporting.
            </Notice>
          )}
          <div className="actions">
            <button
              type="button"
              className="secondary new-session"
              disabled={busy}
              onClick={() => {
                onAction("start");
              }}
            >
              <Icon name="record" />
              New session
            </button>
            <button type="button" disabled={busy || untitled > 0} onClick={onExport}>
              Export
            </button>
          </div>
        </footer>
      )}
    </>
  );
}

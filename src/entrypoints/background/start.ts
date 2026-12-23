import { browser } from "wxt/browser";
import { announceWrites } from "@/application/announce-writes";
import { createSessionDescriber } from "@/application/describe-session";
import { createEventPipeline } from "@/application/event-pipeline";
import { countUntitledBugs } from "@/application/untitled-bugs";
import { createSessionController } from "@/application/session-controller";
import { describeBrowser } from "@/platform/browser/describe-browser";
import { onMarkBugShortcut } from "@/platform/browser/mark-bug-shortcut";
import { showAlert, showCount } from "@/platform/browser/badge";
import { loadRecorderScript } from "@/platform/browser/recorder-script";
import { createSettingsStore } from "@/platform/browser/settings";
import { openSidePanelOnActionClick } from "@/platform/browser/side-panel";
import { createCdpClient } from "@/platform/cdp/client";
import { announceSessionChange, serveRequests } from "@/platform/messaging/server";
import { createDatabaseConnection } from "@/platform/storage/database";
import { createSecretVault } from "@/platform/storage/secret-vault";
import { createSessionStore } from "@/platform/storage/session-store";

export function startBackground() {
  const clock = { now: () => Date.now() };
  const connection = createCdpClient({
    api: browser.debugger,
    clock,
    loadRecorder: loadRecorderScript,
  });
  const store = announceWrites(createSessionStore(createDatabaseConnection()), (batch) => {
    void announceSessionChange(browser.runtime);
    const { session, bugs, deleted } = batch ?? {};
    if (!batch || session || bugs?.length || deleted?.bugs?.length) void showUntitledBugs();
  });
  const showUntitledBugs = async () => {
    await showCount(await countUntitledBugs(store));
  };
  const vault = createSecretVault(browser.storage.session);
  const settings = createSettingsStore(browser.storage.local);
  const pipeline = createEventPipeline({ store, vault, settings, clock });
  const controller = createSessionController({
    connection,
    store,
    vault,
    pipeline,
    describer: createSessionDescriber({ connection, settings, describeBrowser }),
    clock,
  });

  connection.onObserved((observed) => {
    void controller.capture(observed);
  });
  connection.onDisconnected((disconnection) => {
    void controller.handleDisconnection(disconnection);
  });
  onMarkBugShortcut(async () => {
    const result = await controller.markBug();
    if (!result.ok) await showAlert();
  });
  const recovered = controller.recover();
  serveRequests(browser.runtime, { ...controller, sync: () => recovered });
  void showUntitledBugs();
  void openSidePanelOnActionClick();

  return { controller, pipeline, store };
}

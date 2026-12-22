import { browser } from "wxt/browser";
import { announceWrites } from "@/application/announce-writes";
import { createSessionDescriber } from "@/application/describe-session";
import { createEventPipeline } from "@/application/event-pipeline";
import { createSessionController } from "@/application/session-controller";
import { describeBrowser } from "@/platform/browser/describe-browser";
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
  const store = announceWrites(createSessionStore(createDatabaseConnection()), () => {
    void announceSessionChange(browser.runtime);
  });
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
  const recovered = controller.recover();
  serveRequests(browser.runtime, { ...controller, sync: () => recovered });
  void openSidePanelOnActionClick();

  return { controller, pipeline, store };
}

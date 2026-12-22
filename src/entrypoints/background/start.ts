import { browser } from "wxt/browser";
import { announceWrites } from "@/application/announce-writes";
import { createEventPipeline } from "@/application/event-pipeline";
import { createSessionController } from "@/application/session-controller";
import { loadRecorderScript } from "@/platform/browser/recorder-script";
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
  const pipeline = createEventPipeline({ store, vault, clock });
  const controller = createSessionController({
    connection,
    store,
    vault,
    pipeline,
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

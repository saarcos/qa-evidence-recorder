import { browser } from "wxt/browser";
import { createEventPipeline } from "@/application/event-pipeline";
import { createSessionController } from "@/application/session-controller";
import { openSidePanelOnActionClick } from "@/platform/browser/side-panel";
import { createCdpClient } from "@/platform/cdp/client";
import { createDatabaseConnection } from "@/platform/storage/database";
import { createSecretVault } from "@/platform/storage/secret-vault";
import { createSessionStore } from "@/platform/storage/session-store";

export function startBackground() {
  const clock = { now: () => Date.now() };
  const connection = createCdpClient(browser.debugger, clock);
  const store = createSessionStore(createDatabaseConnection());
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
  void controller.recover();
  void openSidePanelOnActionClick();

  return { controller, pipeline, store };
}

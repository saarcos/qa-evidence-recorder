import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { browser } from "wxt/browser";
import { createSessionExporter } from "@/application/export-session";
import { createSessionMonitor } from "@/application/session-monitor";
import { activeTabId } from "@/platform/browser/active-tab";
import { copyText } from "@/platform/browser/clipboard";
import { downloadZip } from "@/platform/browser/download";
import { markBugShortcut } from "@/platform/browser/mark-bug-shortcut";
import { createSettingsStore } from "@/platform/browser/settings";
import { createSessionClient } from "@/platform/messaging/client";
import { createDatabaseConnection } from "@/platform/storage/database";
import { createSecretVault } from "@/platform/storage/secret-vault";
import { createSessionStore } from "@/platform/storage/session-store";
import { App } from "@/ui/App";

const container = document.getElementById("root");
if (!container) throw new Error("Side panel root element is missing");

const client = createSessionClient(browser.runtime);
const store = createSessionStore(createDatabaseConnection());
const monitor = createSessionMonitor({
  store,
  sync: client.sync,
  onSessionChanged: client.onSessionChanged,
});
const { name, version } = browser.runtime.getManifest();
const settings = createSettingsStore(browser.storage.local);
const exporter = createSessionExporter({
  store,
  vault: createSecretVault(browser.storage.session),
  settings,
  creator: { name, version },
});
void monitor.start();

createRoot(container).render(
  <StrictMode>
    <App
      monitor={monitor}
      send={client.send}
      activeTabId={activeTabId}
      exporter={exporter}
      settings={settings}
      markBugShortcut={markBugShortcut}
      screenshot={store.screenshot}
      download={downloadZip}
      copyText={copyText}
    />
  </StrictMode>,
);

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { browser } from "wxt/browser";
import { createSessionMonitor } from "@/application/session-monitor";
import { activeTabId } from "@/platform/browser/active-tab";
import { createSessionClient } from "@/platform/messaging/client";
import { createDatabaseConnection } from "@/platform/storage/database";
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
void monitor.start();

createRoot(container).render(
  <StrictMode>
    <App monitor={monitor} send={client.send} activeTabId={activeTabId} />
  </StrictMode>,
);

import { browser } from "wxt/browser";

export async function openSidePanelOnActionClick(): Promise<void> {
  await browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
}

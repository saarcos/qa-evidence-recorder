import type { browser } from "wxt/browser";
import { expect, test } from "./extension-fixture.ts";

declare const chrome: typeof browser;

test("opens the side panel from the toolbar icon", async ({ serviceWorker }) => {
  await expect
    .poll(() => serviceWorker.evaluate(() => chrome.sidePanel.getPanelBehavior()))
    .toEqual({ openPanelOnActionClick: true });
});

test("renders the side panel page", async ({ context, extensionId }) => {
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await expect(panel.getByRole("heading", { name: "QA Evidence Recorder" })).toBeVisible();
});

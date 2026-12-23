import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EXTENSION_PATH, expect, launchWithExtension, test } from "./extension-fixture.ts";
import { button, exportFiles, startFromPanel, stopFromPanel } from "./panel-actions.ts";

test("continues a session after Chrome was closed while recording", async ({ shop }) => {
  const profile = await mkdtemp(join(tmpdir(), "interrupted-profile-"));
  const open = async () => {
    const context = await launchWithExtension(EXTENSION_PATH, profile);
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    const panel = await context.newPage();
    await panel.goto(`chrome-extension://${new URL(worker.url()).host}/sidepanel.html`);
    const page = await context.newPage();
    await page.goto(shop.shopUrl);
    await page.bringToFront();
    return { context, panel, page };
  };

  const first = await open();
  await startFromPanel(first.panel);
  await first.page.getByRole("link", { name: "Desk lamp" }).click();
  await expect(first.panel.getByText("Navigate to /products/lamp")).toBeVisible();
  await first.context.close();

  const second = await open();
  await expect(second.panel.getByRole("status")).toHaveText("Recording interrupted");
  await button(second.panel, "Reconnect").click();
  await expect(second.panel.getByRole("status")).toHaveText("Recording");
  await second.page.getByRole("link", { name: "Ceramic mug" }).click();
  await expect(second.panel.getByText("Navigate to /products/mug")).toBeVisible();
  await stopFromPanel(second.panel);

  const report = (await exportFiles(second.panel)).get("report.md") ?? "";
  expect(report).toContain("Part of the session may be missing (1 gap)");
  expect(report).toMatch(
    /Click link "Desk lamp"[^]*Recording interrupted: .+\. Resumed at [\d:]+[^]*Click link "Ceramic mug"/,
  );
  await second.context.close();
  await rm(profile, { recursive: true });
});

import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";
import type { browser } from "wxt/browser";
import { expect, test, type Recorder } from "./session-fixture.ts";

declare const chrome: typeof browser;

const button = (panel: Page, name: string | RegExp) =>
  panel.getByRole("button", { name, exact: true });

async function startRecording(panel: Page, recorder: Recorder, url: string) {
  const { page } = await recorder.openTab(url);
  await button(panel, "Start").click();
  await expect(panel.getByRole("status")).toHaveText("Recording");
  return page;
}

async function confirmDeleting(panel: Page, subject: string) {
  await button(panel, `Delete ${subject}`).click();
  const confirmation = panel.getByRole("group", { name: `Confirm deleting ${subject}` });
  await confirmation.getByRole("button", { name: "Delete" }).click();
}

async function exportedText(panel: Page) {
  const downloading = panel.waitForEvent("download");
  await button(panel, "Export").click();
  const files = unzipSync(await readFile(await (await downloading).path()));
  return Object.entries(files)
    .filter(([path]) => !path.endsWith("network.har"))
    .map(([path, bytes]) => path + strFromU8(bytes))
    .join("");
}

test("corrects and deletes evidence before exporting it", async ({ panel, recorder, shop }) => {
  const page = await startRecording(panel, recorder, `${shop.shopUrl}/checkout`);
  await page.getByLabel("Coupon").fill("ana@example.test");
  await page.getByRole("button", { name: "Pay now" }).click();
  await panel.bringToFront();
  await button(panel, "Mark bug").click();
  await panel.getByLabel("Title").fill("Payment fails");
  await panel.getByText("More details (optional)").click();
  await panel.getByLabel("Actual result").fill("Nothing happens");
  await button(panel, "Save bug").click();
  await button(panel, "Mark bug").click();
  await expect(panel.getByRole("form", { name: "Bug 2" })).toBeVisible();
  await button(panel, "Screenshot").click();
  await expect(panel.getByText("3 screenshots saved")).toBeVisible();
  await panel.bringToFront();
  await button(panel, "Stop").click();

  await expect(panel.getByText("1 bug has no title.")).toBeVisible();
  await expect(button(panel, "Export")).toBeDisabled();
  await confirmDeleting(panel, "bug 2");
  await expect(button(panel, "Export")).toBeEnabled();

  await button(panel, "Edit bug 1").click();
  await panel.getByText("More details (optional)").click();
  await expect(panel.getByLabel("Actual result")).toHaveValue("Nothing happens");
  await panel.getByLabel("Title").fill("Card payment fails");
  await panel.getByLabel("Actual result").fill("");
  await button(panel, "Save bug").click();
  await expect(panel.getByRole("list", { name: "Saved bugs" })).toContainText("Card payment fails");

  await panel.getByText("Steps (3)").click();
  const steps = panel.getByRole("list", { name: "Steps" }).getByRole("listitem");
  await button(panel, "Edit step 2").click();
  const second = panel.getByRole("form", { name: "Step 2" });
  await second.getByLabel("Name").fill("Discount code");
  await second.getByLabel("Value").fill("SAVE10");
  await button(panel, "Save step").click();
  await expect(steps.nth(1)).toContainText('Fill "Discount code" with "SAVE10"');
  await button(panel, "Edit step 3").click();
  await expect(panel.getByRole("form", { name: "Step 3" }).getByLabel("Value")).toHaveCount(0);
  await button(panel, "Delete step").click();
  await expect(steps).toHaveCount(2);

  await panel.getByText("Screenshots (2)").click();
  await confirmDeleting(panel, "screenshot 2");
  await expect(panel.getByText("Screenshots (1)")).toBeVisible();

  const text = await exportedText(panel);
  expect(text).toContain("bugs/01-card-payment-fails/screenshot.png");
  expect(text).toContain("Discount code");
  for (const removed of ["ana@example.test", "Nothing happens", "Pay now", "screenshots/01"]) {
    expect(text).not.toContain(removed);
  }
});

test("opens and deletes an earlier session", async ({ panel, recorder, shop }) => {
  await startRecording(panel, recorder, `${shop.shopUrl}/login`);
  await expect(panel.getByText("Saved sessions")).toHaveCount(0);
  await panel.bringToFront();
  await button(panel, "Stop").click();
  await expect(panel.getByText("Steps (1)")).toBeVisible();
  await startRecording(panel, recorder, `${shop.shopUrl}/checkout`);
  await panel.bringToFront();
  await button(panel, "Stop").click();

  await panel.getByText("Saved sessions (2)").click();
  await panel.getByText("Steps (1)").click();
  const sessions = panel.getByRole("list", { name: "Saved sessions" }).getByRole("listitem");
  const steps = panel.getByRole("list", { name: "Steps" });
  await expect(steps).toContainText("/checkout");
  await sessions.nth(1).getByRole("button", { name: "Open session" }).click();
  await panel.getByText("Steps (1)").click();
  await expect(steps).toContainText("/login");

  await sessions.nth(1).getByRole("button", { name: "Delete session" }).click();
  await sessions.nth(1).getByRole("button", { name: "Keep" }).click();
  await expect(sessions).toHaveCount(2);
  await sessions.nth(1).getByRole("button", { name: "Delete session" }).click();
  await sessions.nth(1).getByRole("button", { name: "Delete", exact: true }).click();
  await expect(sessions).toHaveCount(1);
  await panel.getByText("Steps (1)").click();
  await expect(steps).toContainText("/checkout");
  expect(await recorder.sessions()).toHaveLength(1);
});

test("shows why a change failed next to the part being edited", async ({
  panel,
  recorder,
  shop,
}) => {
  await panel.setViewportSize({ width: 380, height: 500 });
  const page = await startRecording(panel, recorder, `${shop.shopUrl}/checkout`);
  await page.getByRole("button", { name: "Pay now" }).click();
  await expect(panel.getByRole("listitem")).toHaveCount(2);
  await panel.bringToFront();
  await button(panel, "Stop").click();
  await panel.getByText("Steps (2)").click();
  await button(panel, "Edit step 2").click();
  await panel.evaluate(() => {
    const answer = { ok: false, error: { type: "invalid-message" } };
    Object.assign(chrome.runtime, { sendMessage: () => Promise.resolve(answer) });
  });
  await panel.evaluate(() => {
    scrollTo(0, document.body.scrollHeight);
  });
  await button(panel, "Save step").click();
  await expect(panel.getByRole("alert")).toContainText("Reload it from chrome://extensions");
  await expect(panel.getByRole("alert")).toBeInViewport({ ratio: 1 });
});

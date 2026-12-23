import type { Page } from "@playwright/test";
import type { browser } from "wxt/browser";
import { expect, test } from "./session-fixture.ts";

declare const chrome: typeof browser;

const button = (panel: Page, name: string) => panel.getByRole("button", { name, exact: true });

test("records and stops from the panel", async ({ panel, recorder, shop }) => {
  await expect(panel.getByRole("heading", { name: "Ready to record" })).toBeVisible();
  const { page, tabId } = await recorder.openTab(shop.shopUrl);
  await button(panel, "Start").click();
  await expect(panel.getByRole("status")).toHaveText("Recording");
  expect(await recorder.sessions()).toMatchObject([{ status: "recording", tabId }]);

  await page.evaluate(async () => {
    console.log("fine");
    console.error("broken");
    await fetch("/missing");
  });
  await expect(panel.getByRole("group", { name: "Network" })).toHaveText(
    /^1Failed requestsof \d+ in total$/,
  );
  await expect(panel.getByRole("group", { name: "Console" })).toHaveText(/^[12]Console errors/);

  await button(panel, "Stop").click();
  await expect(panel.getByRole("status")).toHaveText("Session saved");
  await expect(button(panel, "New session")).toBeEnabled();
});

test("shows the real state after closing and opening the panel", async ({
  context,
  panel,
  recorder,
  shop,
}) => {
  const { tabId } = await recorder.openTab(shop.shopUrl);
  await recorder.start(tabId);
  const reopened = await context.newPage();
  await reopened.goto(panel.url());
  await expect(reopened.getByRole("status")).toHaveText("Recording");

  await button(reopened, "Stop").click();
  await expect(reopened.getByRole("status")).toHaveText("Session saved");
  await expect(panel.getByRole("status")).toHaveText("Session saved");
});

test("keeps controlling the session after the worker is killed", async ({
  panel,
  recorder,
  shop,
}) => {
  await recorder.openTab(shop.shopUrl);
  await button(panel, "Start").click();
  await expect(panel.getByRole("status")).toHaveText("Recording");
  await recorder.killWorker();
  await button(panel, "Stop").click();
  await expect(panel.getByRole("status")).toHaveText("Session saved");
});

test("explains that a browser page cannot be recorded", async ({ panel, recorder }) => {
  await recorder.openTab("chrome://version");
  await button(panel, "Start").click();
  await expect(panel.getByRole("alert")).toContainText("Chrome does not allow recording this page");
  await expect(button(panel, "Start")).toBeEnabled();
});

test("offers to reconnect or stop an interrupted session", async ({ panel, recorder, shop }) => {
  const { page } = await recorder.openTab(shop.shopUrl);
  await button(panel, "Start").click();
  await expect(panel.getByRole("status")).toHaveText("Recording");
  await page.close();
  await expect(panel.getByRole("status")).toHaveText("Recording interrupted");
  await expect(button(panel, "Stop")).toBeEnabled();

  const { tabId } = await recorder.openTab(shop.shopUrl);
  await button(panel, "Reconnect").click();
  await expect(panel.getByRole("status")).toHaveText("Recording");
  expect(await recorder.sessions()).toMatchObject([{ status: "recording", tabId }]);
});

test("rejects a message with an invalid shape", async ({ panel, recorder }) => {
  const answer = await panel.evaluate(() =>
    chrome.runtime.sendMessage<unknown, unknown>({ type: "start", tabId: "1" }),
  );
  expect(answer).toEqual({ ok: false, error: { type: "invalid-message" } });
  expect(await recorder.sessions()).toEqual([]);
});

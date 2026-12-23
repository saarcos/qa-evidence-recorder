import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { BrowserContext, Page } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";
import type { browser } from "wxt/browser";
import { EXTENSION_PATH, launchWithExtension } from "./extension-fixture.ts";
import { expect, test } from "./session-fixture.ts";

declare const chrome: typeof browser;

const PASSWORD = "e2e-password-55120";
const TOKENS = ["demo-access-token-7f3a91", "demo-session-cookie-c25e08"];

const button = (panel: Page, name: string) => panel.getByRole("button", { name, exact: true });
const tokenChoice = (panel: Page) => panel.getByRole("radio", { name: "Real tokens" });

const tokensInMemory = async () => JSON.stringify(await chrome.storage.session.get(null));

async function recordLogin(panel: Page, page: Page) {
  await button(panel, "Start").click();
  await expect(panel.getByRole("status")).toHaveText("Recording");
  await page.getByLabel("Email").fill("tester@example.com");
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect.poll(() => panel.evaluate(tokensInMemory)).toContain(TOKENS[0]);
  await panel.bringToFront();
  await button(panel, "Stop").click();
  await expect(panel.getByRole("status")).toHaveText("Session saved");
  await button(panel, "Export").click();
}

async function openPages(context: BrowserContext, extensionId: string, url: string) {
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  const page = await context.newPage();
  await page.goto(url);
  await page.bringToFront();
  return { panel, page };
}

async function downloadFrom(panel: Page, name: string) {
  const downloading = panel.waitForEvent("download");
  await button(panel, name).click();
  const download = await downloading;
  const entries = Object.entries(unzipSync(await readFile(await download.path())));
  const files = new Map(
    entries.map(([path, bytes]) => [path.split("/").at(-1) ?? "", strFromU8(bytes)]),
  );
  const filesWith = (text: string) =>
    [...files].filter(([, content]) => content.includes(text)).map(([file]) => file);
  return { fileName: download.suggestedFilename(), files, filesWith };
}

test("exports a redacted zip, then one with real tokens after confirming", async ({
  panel,
  recorder,
  shop,
}) => {
  const { page } = await recorder.openTab(`${shop.shopUrl}/login`);
  await recordLogin(panel, page);

  const redacted = await downloadFrom(panel, "Export .zip");
  expect(redacted.fileName).toMatch(/^qa-session-[\d-]+\.zip$/);
  expect(redacted.filesWith("/api/login")).toContain("network.har");
  for (const secret of [PASSWORD, ...TOKENS]) expect(redacted.filesWith(secret)).toEqual([]);

  await tokenChoice(panel).check();
  await button(panel, "Export .zip").click();
  await expect(panel.getByRole("group", { name: "Confirm real tokens" })).toBeVisible();
  const complete = await downloadFrom(panel, "Export with tokens");
  expect(complete.files.has("network.har")).toBe(false);
  for (const token of TOKENS) expect(complete.filesWith(token)).toEqual(["network.UNREDACTED.har"]);
  expect(complete.filesWith(PASSWORD)).toEqual([]);
  await expect(tokenChoice(panel)).not.toBeChecked();
  await expect(tokenChoice(panel)).toBeEnabled();
});

test("warns about what redaction does not detect", async ({ panel, recorder, shop }) => {
  const { tabId } = await recorder.openTab(shop.shopUrl);
  await recorder.start(tabId);
  await expect(panel.getByRole("status")).toHaveText("Recording");
  await expect(button(panel, "Export")).toBeHidden();
  await recorder.stop();
  await button(panel, "Export").click();
  await panel.getByText("Check the files before sharing them").click();
  await expect(panel.getByText("Personal data, such as names and emails.")).toBeVisible();
});

test("disables real tokens after closing and opening Chrome", async ({ shop }) => {
  const profile = await mkdtemp(join(tmpdir(), "export-profile-"));
  const open = async () => {
    const context = await launchWithExtension(EXTENSION_PATH, profile);
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    const extensionId = new URL(worker.url()).host;
    return { context, ...(await openPages(context, extensionId, `${shop.shopUrl}/login`)) };
  };

  const first = await open();
  await recordLogin(first.panel, first.page);
  await expect(tokenChoice(first.panel)).toBeEnabled();
  await first.context.close();

  const second = await open();
  await expect(second.panel.getByRole("status")).toHaveText("Session saved");
  await button(second.panel, "Export").click();
  await expect(second.panel.getByText("Not available: real tokens are kept only")).toBeVisible();
  await expect(tokenChoice(second.panel)).toBeDisabled();
  const { filesWith } = await downloadFrom(second.panel, "Export .zip");
  expect(filesWith("/api/login")).toContain("network.har");
  await second.context.close();
  await rm(profile, { recursive: true });
});

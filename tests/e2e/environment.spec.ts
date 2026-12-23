import type { Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { strFromU8, unzipSync } from "fflate";
import { expect, test } from "./session-fixture.ts";

const button = (panel: Page, name: string) => panel.getByRole("button", { name, exact: true });
const tested = (panel: Page) => panel.getByRole("region", { name: "Tested version" });

async function openSettings(panel: Page) {
  await panel.bringToFront();
  await button(panel, "Settings").click();
}

async function addRule(panel: Page, site: string, kind: string, label: string, target: string) {
  await panel.bringToFront();
  await panel.getByLabel("Site", { exact: true }).fill(site);
  await panel.getByLabel("The version is in").selectOption(kind);
  await panel.getByLabel(label, { exact: true }).fill(target);
  await button(panel, "Save rule").click();
  await expect(button(panel, `Remove the rule for ${site}`)).toBeVisible();
  await button(panel, "Back").click();
}

async function record(panel: Page) {
  await panel.getByRole("button", { name: /^(Start|New session)$/ }).click();
  await expect(panel.getByRole("status")).toHaveText("Recording");
}

async function stop(panel: Page) {
  await panel.bringToFront();
  await button(panel, "Stop").click();
  await expect(panel.getByRole("status")).toHaveText("Session saved");
}

test("records the environment and the version tag of the page", async ({
  panel,
  recorder,
  shop,
}) => {
  const { page } = await recorder.openTab(shop.shopUrl);
  await record(panel);
  await expect(tested(panel)).toContainText("1.4.2-demo Read from the page.");
  await expect(tested(panel)).toContainText("zoom 100%");
  const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  expect(await recorder.sessions()).toMatchObject([
    {
      site: new URL(shop.shopUrl).host,
      environment: { viewport, zoom: 1, devicePixelRatio: 1 },
      build: { value: "1.4.2-demo", source: "meta" },
    },
  ]);
});

test("measures the page once Chrome has finished changing its size", async ({ recorder, shop }) => {
  const { page, tabId } = await recorder.openTab(shop.shopUrl);
  await recorder.start(tabId);
  await page.setViewportSize({ width: 1280, height: 663 });
  await expect
    .poll(async () => (await recorder.sessions())[0]?.environment?.viewport)
    .toEqual({ width: 1280, height: 663 });
});

test("reads the version from each kind of rule", async ({ panel, recorder, shop }) => {
  const { page } = await recorder.openTab(shop.shopUrl);
  await page.addScriptTag({ content: 'const APP = { version: "variable-7" };' });
  const site = new URL(shop.shopUrl).host;
  for (const [kind, label, target, expected] of [
    ["variable", "Variable name", "APP.version", "variable-7"],
    ["selector", "CSS selector", "footer", "This shop fails on purpose. No real data or payments."],
  ] as const) {
    await openSettings(panel);
    await addRule(panel, site, kind, label, target);
    await page.bringToFront();
    await record(panel);
    await expect(tested(panel)).toContainText(`${expected} Read with your rule`);
    await stop(panel);
  }
});

test("asks the site for its version without leaving a trace in the evidence", async ({
  panel,
  recorder,
  shop,
}) => {
  const { page } = await recorder.openTab(shop.shopUrl);
  const site = new URL(shop.shopUrl).host;
  for (const [path, expected] of [
    ["/version.json", "1.4.2-demo Read with your rule"],
    ["/missing-version.json", "1.4.2-demo Read from the page."],
  ] as const) {
    await openSettings(panel);
    await addRule(panel, site, "endpoint", "Path", path);
    await page.bringToFront();
    const asked = page.waitForResponse(`**${path}`);
    await record(panel);
    await asked;
    await expect(tested(panel)).toContainText(expected);
    await page.evaluate(() => fetch("/api/products"));
    const [session] = await recorder.sessions();
    const id = session?.id ?? "";
    await expect
      .poll(async () => (await recorder.network(id)).map(({ request }) => request.url))
      .toEqual([`${shop.shopUrl}/api/products`]);
    expect((await recorder.events(id)).filter(({ type }) => type === "console")).toEqual([]);
    await stop(panel);
  }
});

test("suggests the last manual version and saves it only when confirmed", async ({
  panel,
  recorder,
  shop,
}) => {
  await recorder.openTab(`${shop.partnerUrl}/approve`);
  await record(panel);
  await expect(tested(panel)).toContainText("Not detected");
  await panel.getByLabel("Version", { exact: true }).fill("9.1");
  await button(panel, "Save version").click();
  await expect(tested(panel)).toContainText("9.1 Entered by you.");
  await stop(panel);

  await recorder.openTab(`${shop.partnerUrl}/approve`);
  await record(panel);
  await expect(panel.getByLabel("Version", { exact: true })).toHaveValue("9.1");
  await expect(tested(panel)).toContainText("Not detected");
  expect((await recorder.sessions())[0]?.build).toEqual({ value: null, source: "none" });
  await stop(panel);
  await button(panel, "Confirm version").click();
  await expect(tested(panel)).toContainText("9.1 Entered by you.");
});

test("hides a field added in settings, also in earlier sessions", async ({
  panel,
  recorder,
  shop,
}) => {
  const { page } = await recorder.openTab(shop.shopUrl);
  await record(panel);
  const send = () => page.evaluate(() => fetch("/api/products?cedula=0912345678"));
  await send();
  await expect.poll(async () => (await recorder.stored()).disk).toContain("0912345678");
  await stop(panel);

  await openSettings(panel);
  await panel.getByLabel("Field name").fill("password");
  await button(panel, "Hide this field").click();
  await expect(panel.getByRole("alert")).toHaveText('"password" is already hidden.');
  await panel.getByLabel("Field name").fill("cedula");
  await button(panel, "Hide this field").click();
  await expect(button(panel, "Remove cedula")).toBeVisible();
  await button(panel, "Back").click();
  await button(panel, "Export").click();

  const downloading = panel.waitForEvent("download");
  await button(panel, "Export .zip").click();
  const zip = unzipSync(await readFile(await (await downloading).path()));
  const exported = Object.values(zip)
    .map((bytes) => strFromU8(bytes))
    .join();
  expect(exported).toContain("cedula=");
  expect(exported).not.toContain("0912345678");

  await button(panel, "Back").click();
  await page.bringToFront();
  await record(panel);
  await send();
  const [session] = await recorder.sessions();
  await expect
    .poll(async () => (await recorder.network(session?.id ?? "")).map(({ request }) => request.url))
    .toContainEqual(expect.stringMatching(/cedula=(\[|%5B)REDACTED/));
});

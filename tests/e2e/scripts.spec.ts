import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";
import { expect, test, type Recorder } from "./session-fixture.ts";

const button = (panel: Page, name: string) => panel.getByRole("button", { name, exact: true });

async function openEditor(panel: Page, recorder: Recorder, url: string) {
  const { page } = await recorder.openTab(url);
  await button(panel, "Start").click();
  await expect(panel.getByRole("status")).toHaveText("Recording");
  const [session] = await recorder.sessions();
  await panel.bringToFront();
  await panel.getByText("Console scripts").click();
  const scripts = async () =>
    (await recorder.events(session?.id ?? "")).filter((event) => event.type === "script");
  const run = async (code: string) => {
    const before = (await scripts()).length;
    await panel.getByRole("textbox", { name: "Script", exact: true }).fill(code);
    await button(panel, "Run").click();
    await expect.poll(async () => (await scripts()).length, { timeout: 15_000 }).toBe(before + 1);
    await expect(button(panel, "Run")).toBeEnabled();
    return (await scripts()).at(-1);
  };
  return { page, run, scripts };
}

test("runs scripts in the page and saves what they return", async ({ panel, recorder, shop }) => {
  const { page, run } = await openEditor(panel, recorder, shop.shopUrl);
  await page.evaluate(() => {
    Object.assign(globalThis, { shopTotal: 42 });
  });
  expect(await run("shopTotal")).toMatchObject({ result: "42", url: `${shop.shopUrl}/` });
  expect(
    await run("const paid = await new Promise((r) => setTimeout(() => r(true), 50)); ({ paid })"),
  ).toMatchObject({ result: '{\n  "paid": true\n}' });
  expect(await run("const paid = 2; paid")).toMatchObject({ result: "2" });
  expect(await run("({ password: 'hunter2' })")).toMatchObject({
    code: "({ password: '[REDACTED]' })",
    result: expect.stringContaining('"password": "[REDACTED]"'),
  });
  expect(await run("window")).toMatchObject({
    result: expect.stringMatching(/^Window/),
  });
  expect(await run("document.body")).toMatchObject({
    result: expect.stringMatching(/^body/),
  });
  expect(await run("new Map([[1, 2]])")).toMatchObject({ result: "Map(1) {1 => 2}" });
  expect(await run("undefined")).toMatchObject({ result: "undefined" });
  expect(await run("missing.value")).toMatchObject({
    error: expect.stringMatching(/^ReferenceError: missing is not defined/),
  });
  expect(
    await run("await fetch('/none'); location.reload(); await new Promise(() => {})"),
  ).toMatchObject({ error: "The page changed or closed before the script finished." });
});

test("cuts an endless loop after 10 s", async ({ panel, recorder, shop }) => {
  const { page, run } = await openEditor(panel, recorder, shop.shopUrl);
  const script = await run("while (true) {}");
  expect(script).toMatchObject({ error: "Chrome stopped the script after 10 s." });
  expect(await page.evaluate(() => 1 + 1)).toBe(2);
});

test("stops waiting for a promise that never ends, without blocking the panel", async ({
  panel,
  recorder,
  shop,
}) => {
  const { scripts } = await openEditor(panel, recorder, shop.shopUrl);
  await panel
    .getByRole("textbox", { name: "Script", exact: true })
    .fill("await new Promise(() => {})");
  await button(panel, "Run").click();
  await expect(button(panel, "Running…")).toBeDisabled();
  await button(panel, "Mark bug").click();
  await panel.getByLabel("Title").fill("Frozen");
  await button(panel, "Save bug").click();
  await expect.poll(async () => (await scripts()).length, { timeout: 15_000 }).toBe(1);
  expect((await scripts())[0]).toMatchObject({
    error: "Stopped waiting after 10 s. The script may still be running in the page.",
  });
  await expect(panel.getByRole("list", { name: "Used scripts" })).toContainText("Failed");
});

test("takes the scripts of a bug to the ticket", async ({ panel, recorder, shop }) => {
  const { run } = await openEditor(panel, recorder, shop.shopUrl);
  await panel.getByLabel("Script name (optional)").fill("set-expired-card");
  await run("1 + 1");
  await button(panel, "Save for later").click();
  await expect(button(panel, "Update saved")).toBeDisabled();
  await panel.getByLabel("Script name (optional)").fill("");
  await run("2 + 2");
  await button(panel, "Use set-expired-card").click();
  await expect(panel.getByRole("textbox", { name: "Script", exact: true })).toHaveValue("1 + 1");

  await button(panel, "Mark bug").click();
  await panel.getByLabel("Title").fill("Payment fails");
  const included = panel.getByRole("group", { name: "Scripts included in the ticket" });
  await expect(included.getByRole("checkbox")).toHaveCount(2);
  await included.getByRole("checkbox", { name: /^Script 2/ }).click();
  await expect(included.getByRole("checkbox", { name: /^Script 2/ })).not.toBeChecked();
  await button(panel, "Save bug").click();
  await button(panel, "Stop").click();
  await expect(panel.getByRole("status")).toHaveText("Session saved");

  const [session] = await recorder.sessions();
  await button(panel, "Add one from DevTools").click();
  await panel.getByLabel("Script you ran").fill("clearCart()");
  const time = panel.getByLabel("Time you ran it");
  const now = await time.inputValue();
  await time.fill(now.startsWith("12") ? "03:00:00" : "12:00:00");
  await button(panel, "Add script").click();
  await expect(panel.getByRole("alert")).toContainText("between the start and the end");
  await time.fill(
    await panel.evaluate((at) => new Date(at).toTimeString().slice(0, 8), session?.startedAt ?? 0),
  );
  await button(panel, "Add script").click();
  await expect(panel.getByRole("list", { name: "Evidence" })).toContainText("Added manually");
  await expect(button(panel, "Scripts 3")).toBeVisible();

  await button(panel, "Export").click();
  const downloading = panel.waitForEvent("download");
  await button(panel, "Export .zip").click();
  const files = unzipSync(await readFile(await (await downloading).path()));
  const contentOf = (ending: string) =>
    strFromU8(
      Object.entries(files).find(([path]) => path.endsWith(ending))?.[1] ?? new Uint8Array(),
    );
  const ticket = contentOf("ticket.md");
  expect(ticket).toContain('`Run script "set-expired-card"`');
  expect(ticket).toContain("clearCart()");
  expect(ticket).toContain("Added manually");
  expect(ticket).not.toContain("2 + 2");
  expect(contentOf("/scripts/02-set-expired-card.js")).toBe("1 + 1\n");
  expect(contentOf("/scripts/02-set-expired-card.result.txt")).toBe("2\n");
  expect(contentOf("report.md")).toContain("(added manually)");
});

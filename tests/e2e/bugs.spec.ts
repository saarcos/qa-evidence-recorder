import { readFile } from "node:fs/promises";
import type { Dialog, Page, Worker } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";
import type { browser } from "wxt/browser";
import { expect, test, type Recorder } from "./session-fixture.ts";

declare const chrome: typeof browser;

const button = (panel: Page, name: string) => panel.getByRole("button", { name, exact: true });
const preview = (panel: Page) => panel.getByRole("img", { name: "Page when the bug was marked" });

async function startRecording(panel: Page, recorder: Recorder, url: string) {
  const { page } = await recorder.openTab(url);
  await button(panel, "Start").click();
  await expect(panel.getByRole("status")).toHaveText("Recording");
  const [session] = await recorder.sessions();
  return { page, sessionId: session?.id ?? "" };
}

const badge = (worker: Worker) => worker.evaluate(() => chrome.action.getBadgeText({}));

test("marks a bug, describes it and exports its screenshot", async ({
  panel,
  recorder,
  serviceWorker,
  shop,
}) => {
  const { page, sessionId } = await startRecording(panel, recorder, `${shop.shopUrl}/checkout`);
  const size = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  await page.getByRole("button", { name: "Pay now" }).click();
  await expect
    .poll(async () => (await recorder.events(sessionId)).map((event) => JSON.stringify(event)))
    .toContainEqual(expect.stringContaining("TypeError"));
  await panel.bringToFront();
  await button(panel, "Mark bug").click();
  await expect(preview(panel)).toBeVisible();
  await expect
    .poll(() => preview(panel).evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBe(size.width);
  expect(await recorder.bugs(sessionId)).toMatchObject([
    { status: "draft", url: `${shop.shopUrl}/checkout`, capture: "taken" },
  ]);
  await expect.poll(() => badge(serviceWorker)).toBe("1");

  await panel.getByLabel("Title").fill("Payment fails");
  await panel.getByRole("radio", { name: "High" }).check();
  await panel.getByLabel("Actual result").fill("Nothing happens");
  await button(panel, "Save bug").click();
  await expect(panel.getByRole("list", { name: "Bugs" })).toContainText("Payment fails");
  await expect.poll(() => badge(serviceWorker)).toBe("");

  await button(panel, "Screenshot").click();
  await expect(panel.getByText("2 screenshots saved")).toBeVisible();
  await button(panel, "Stop").click();
  await button(panel, "Export").click();
  await expect(panel.getByRole("note")).toContainText("Screenshots are exported exactly");

  await button(panel, "Back").click();
  await button(panel, "Settings").click();
  await panel.getByLabel("Seconds before").fill("60");
  await button(panel, "Save seconds").click();
  await expect(button(panel, "Save seconds")).toBeDisabled();
  await button(panel, "New template").click();
  await panel.getByLabel("Template name").fill("Short");
  await panel.getByLabel("Template text").fill("# {{title}}\n\n{{steps}}\n\n{{titel}}");
  await expect(panel.getByRole("note")).toContainText("{{titel}}");
  await button(panel, "Save template").click();
  await expect(panel.getByRole("list", { name: "Ticket templates" })).toContainText("Short");
  await button(panel, "Back").click();
  await button(panel, "Export").click();
  await expect(panel.getByRole("combobox", { name: "Ticket template" })).toHaveValue("default");
  await panel.getByRole("combobox", { name: "Ticket template" }).selectOption("Short");
  await expect(panel.getByRole("note").first()).toContainText("{{titel}}");

  const downloading = panel.waitForEvent("download");
  await button(panel, "Export .zip").click();
  const files = unzipSync(await readFile(await (await downloading).path()));
  const contentOf = (ending: string) =>
    Object.entries(files).find(([path]) => path.endsWith(ending))?.[1] ?? new Uint8Array();
  const png = contentOf("/bugs/01-payment-fails/screenshot.png");
  expect(strFromU8(png.slice(1, 4))).toBe("PNG");
  const report = strFromU8(contentOf("/report.md"));
  expect(report).toContain("(60 s before to 5 s after)");
  expect(report).toContain("](bugs/01-payment-fails/screenshot.png)");
  expect(report).toContain('STEP     Click button "Pay now"');
  expect(report).toMatch(/NETWORK {2}POST \/api\/orders -> 500 \(\d+ ms\)/);
  expect(report).toMatch(/BUG 01 {3}Payment fails/);
  expect(report.split("## Timeline")[1]).not.toContain("Failed to load resource");
  const ticket = strFromU8(contentOf("/bugs/01-payment-fails/ticket.md"));
  expect(ticket).toMatch(/^# Payment fails\n\n1\. `Navigate to http/);
  expect(ticket).toContain('`Click button "Pay now"`');
  expect(ticket.endsWith("\n\n{{titel}}\n")).toBe(true);
  expect(strFromU8(contentOf("/bugs/01-payment-fails/console.txt"))).toContain("TypeError");
  expect(JSON.parse(strFromU8(contentOf("session.json")))).toMatchObject({
    bugs: [{ title: "Payment fails", severity: "high", actual: "Nothing happens" }],
    screenshots: [
      { file: "bugs/01-payment-fails/screenshot.png" },
      { file: expect.stringMatching(/^screenshots\/01-/) as unknown },
    ],
  });
  await panel.reload();
  await button(panel, "Export").click();
  await expect(panel.getByRole("combobox", { name: "Ticket template" })).toContainText("Short");
  await expect(panel.getByRole("option", { name: "Short", selected: true })).toBeAttached();
});

test("shows the AI prompt of a bug and copies it", async ({ context, panel, recorder, shop }) => {
  const { page, sessionId } = await startRecording(panel, recorder, `${shop.shopUrl}/checkout`);
  await page.getByRole("button", { name: "Pay now" }).click();
  await expect
    .poll(async () => (await recorder.events(sessionId)).map((event) => JSON.stringify(event)))
    .toContainEqual(expect.stringContaining("TypeError"));
  await panel.bringToFront();
  await button(panel, "Mark bug").click();
  await panel.getByLabel("Title").fill("Payment fails");
  await button(panel, "Save bug").click();
  await expect(panel.getByRole("list", { name: "Bugs" })).toContainText("Payment fails");
  await expect(button(panel, "AI prompt for bug 1")).toHaveCount(0);
  await button(panel, "Stop").click();
  await button(panel, "AI prompt for bug 1").click();

  const prompt = panel.getByRole("textbox", { name: "Prompt" });
  await expect(prompt).toHaveValue(/## failed_requests\n\n```text\nPOST .*\/api\/orders -> 500/);
  await expect(prompt).toHaveValue(/TypeError/);
  await expect(panel.getByText(/^About [\d,]+ tokens\./)).toBeVisible();
  await button(panel, "Copy prompt").click();
  await expect(panel.getByRole("status")).toHaveText("Copied.");
  await context.grantPermissions(["clipboard-read"]);
  const copied = await panel.evaluate(() => navigator.clipboard.readText());
  expect(copied.replaceAll("\r\n", "\n")).toBe(await prompt.inputValue());

  await button(panel, "Back").click();
  await expect(panel.getByRole("list", { name: "Evidence" })).toContainText("Payment fails");

  await button(panel, "Settings").click();
  await panel.getByLabel("Extra instructions").fill("Create it as a Bug in ADO.");
  await button(panel, "Save instructions").click();
  await expect(button(panel, "Save instructions")).toBeDisabled();
  await panel.reload();
  await button(panel, "Settings").click();
  await expect(panel.getByLabel("Extra instructions")).toHaveValue("Create it as a Bug in ADO.");
  await button(panel, "Back").click();
  await button(panel, "AI prompt for bug 1").click();
  await expect(prompt).toHaveValue(/\n\nCreate it as a Bug in ADO\.\n\n# Template\n/);
});

test("saves a page message and takes the screenshot when it closes", async ({
  panel,
  recorder,
  shop,
}) => {
  const { page, sessionId } = await startRecording(panel, recorder, `${shop.shopUrl}/checkout`);
  const opened = new Promise<Dialog>((resolve) => page.once("dialog", resolve));
  const clicked = page.getByRole("button", { name: "Apply coupon" }).click();
  const dialog = await opened;
  await button(panel, "Mark bug").click();
  await expect(panel.getByText("The page was showing this message")).toContainText(
    "This coupon is not valid",
  );
  expect(await recorder.bugs(sessionId)).toMatchObject([
    { capture: "pending", url: `${shop.shopUrl}/checkout` },
  ]);
  await dialog.accept();
  await clicked;
  await expect(preview(panel)).toBeVisible();
  await expect(panel.getByText("taken after the message was closed")).toBeVisible();
});

test("keeps the text already written when another bug is marked", async ({
  panel,
  recorder,
  shop,
}) => {
  await startRecording(panel, recorder, shop.shopUrl);
  await panel.bringToFront();
  await button(panel, "Mark bug").click();
  await panel.getByLabel("Title").fill("First bug");
  await button(panel, "Settings").click();
  await button(panel, "Back").click();
  await button(panel, "Mark bug").click();
  await button(panel, "Add a title to bug 2").click();
  await expect(panel.getByRole("form", { name: "Bug 2" })).toBeVisible();
  await button(panel, "Add a title to bug 1").click();
  await expect(panel.getByRole("form", { name: "Bug 1" }).getByLabel("Title")).toHaveValue(
    "First bug",
  );
  await button(panel, "Finish later").click();
  await button(panel, "Stop").click();
  await button(panel, "Add a title to bug 1").click();
  await expect(panel.getByRole("textbox", { name: "Title" })).toHaveValue("First bug");
});

test("captures the recorded tab while another one is in front", async ({
  context,
  panel,
  recorder,
  shop,
}) => {
  const { sessionId } = await startRecording(panel, recorder, shop.shopUrl);
  const other = await context.newPage();
  await other.bringToFront();
  await button(panel, "Mark bug").click();
  await expect(preview(panel)).toBeVisible();
  expect(await recorder.bugs(sessionId)).toMatchObject([
    { capture: "taken", url: shop.shopUrl + "/" },
  ]);
});

test("marks a bug with the shortcut while the panel is closed", async ({
  context,
  extensionId,
  panel,
  recorder,
  serviceWorker,
  shop,
}) => {
  const press = () =>
    serviceWorker.evaluate(() => {
      const event = chrome.commands.onCommand as unknown as { dispatch: (name: string) => void };
      event.dispatch("mark-bug");
    });
  await press();
  await expect.poll(() => badge(serviceWorker)).toBe("!");
  const { page } = await startRecording(panel, recorder, shop.shopUrl);
  await expect.poll(() => badge(serviceWorker)).toBe("");
  const shortcut = await panel.evaluate(async () => {
    const commands = await chrome.commands.getAll();
    return commands.find(({ name }) => name === "mark-bug")?.shortcut;
  });
  expect(shortcut).toBeTruthy();
  await expect(panel.getByText(`Mark bug from the page with ${String(shortcut)}.`)).toBeVisible();
  await panel.close();
  await page.bringToFront();
  await press();
  await expect.poll(() => badge(serviceWorker)).toBe("1");

  const reopened = await context.newPage();
  await reopened.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await expect(preview(reopened)).toBeVisible();
});

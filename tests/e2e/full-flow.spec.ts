import type { createHar } from "@/core/har/har";
import { button, exportFiles, startFromPanel, stopFromPanel } from "./panel-actions.ts";
import { expect, test } from "./session-fixture.ts";

const PASSWORD = "full-flow-password-37";

test("takes a failed purchase from the first click to the exported ticket", async ({
  panel,
  recorder,
  shop,
}) => {
  const { page } = await recorder.openTab(shop.shopUrl);
  await startFromPanel(panel);
  await page.getByRole("link", { name: "Sign in" }).click();
  await page.getByLabel("Email").fill("tester@example.com");
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("link", { name: "Desk lamp" }).click();
  await page.getByRole("button", { name: "Add to cart" }).click();
  await page.getByRole("button", { name: "Pay now" }).click();
  await expect(panel.getByRole("group", { name: "Console" })).toHaveText(/^[12]Console errors/);

  await panel.bringToFront();
  await panel.getByText("Console scripts").click();
  await panel.getByLabel("Script name (optional)").fill("read-cart");
  await panel
    .getByRole("textbox", { name: "Script", exact: true })
    .fill("sessionStorage.getItem('cart')");
  await button(panel, "Run").click();
  await expect(panel.getByRole("list", { name: "Used scripts" })).toContainText("read-cart");

  await button(panel, "Mark bug").click();
  await panel.getByLabel("Title").fill("Payment fails");
  await panel.getByLabel("Expected result").fill("The order is confirmed");
  await expect(panel.getByRole("img", { name: "Page when the bug was marked" })).toBeVisible();
  await button(panel, "Save bug").click();
  await stopFromPanel(panel);

  const files = await exportFiles(panel);
  const folder = "bugs/01-payment-fails";
  expect([...files.keys()].toSorted()).toEqual([
    `${folder}/console.txt`,
    `${folder}/prompt.md`,
    `${folder}/screenshot.png`,
    `${folder}/scripts/01-read-cart.js`,
    `${folder}/scripts/01-read-cart.result.txt`,
    `${folder}/ticket.md`,
    "console.json",
    "network.har",
    "report.md",
    "session.json",
  ]);

  const ticket = files.get(`${folder}/ticket.md`);
  const story = [
    'Click link "Sign in"',
    'Fill "Password" with "[hidden]"',
    'Click link "Desk lamp"',
    'Click button "Add to cart"',
    'Click button "Pay now"',
    'Run script "read-cart"',
  ];
  const positions = story.map((step) => ticket?.indexOf(step) ?? -1);
  expect(positions).not.toContain(-1);
  expect(positions).toEqual(positions.toSorted((a, b) => a - b));
  expect(ticket).toContain("The order is confirmed");

  const report = files.get("report.md");
  expect(report).toContain("Bugs: 1 (1 medium)");
  expect(report).toContain("Failed requests: 1");
  expect(report).toMatch(/NETWORK {2}POST \/api\/orders -> 500/);
  expect(report).not.toContain("Not everything was recorded");

  expect(files.get(`${folder}/console.txt`)).toContain("TypeError");
  expect(files.get(`${folder}/scripts/01-read-cart.result.txt`)).toContain("lamp");
  const har = JSON.parse(files.get("network.har") ?? "") as ReturnType<typeof createHar>;
  expect(har.log.entries).toContainEqual(
    expect.objectContaining({
      request: expect.objectContaining({ url: `${shop.shopUrl}/api/orders`, method: "POST" }),
      response: expect.objectContaining({ status: 500 }),
    }),
  );
  for (const [file, content] of files) expect(content, file).not.toContain(PASSWORD);
});

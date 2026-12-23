import type { Page } from "@playwright/test";
import { actionTexts } from "@/core/report/action-text";
import { expect, test, type Recorder } from "./session-fixture.ts";

const PASSWORD = "steps-password-91";

async function startSession(recorder: Recorder, url: string) {
  const { page, tabId } = await recorder.openTab(url);
  const started = await recorder.start(tabId);
  if (!started.ok) throw new Error(JSON.stringify(started.error));
  const { id } = started.session;
  const texts = async () =>
    actionTexts(
      (await recorder.events(id)).filter(
        (event) => event.type === "step" || event.type === "navigation",
      ),
    );
  return { page, tabId, texts };
}

const click = (page: Page, name: string) => page.getByRole("button", { name }).click();

test("records a purchase as readable steps", async ({ recorder, shop }) => {
  const { page, texts } = await startSession(recorder, shop.shopUrl);
  await page.getByRole("link", { name: "Sign in" }).click();
  await page.getByLabel("Email").fill("ana@example.test");
  await page.getByLabel("Password").fill(PASSWORD);
  await click(page, "Sign in");
  await page.getByRole("link", { name: "Desk lamp" }).click();
  await click(page, "Add to cart");
  await click(page, "Pay later");
  await click(page, "Approve plan");
  await expect
    .poll(texts)
    .toEqual([
      `Navigate to ${shop.shopUrl}/`,
      'Click link "Sign in"',
      "Navigate to /login",
      'Fill "Email" with "ana@example.test"',
      'Fill "Password" with "[hidden]"',
      'Click button "Sign in"',
      "Navigate to /",
      'Click link "Desk lamp"',
      "Navigate to /products/lamp",
      'Click button "Add to cart"',
      "Navigate to /checkout",
      'Click button "Pay later"',
      `Navigate to ${shop.partnerUrl}/approve`,
      'Click button "Approve plan"',
    ]);
  const { disk, memory } = await recorder.stored();
  expect(disk + memory).not.toContain(PASSWORD);
});

test("does not repeat steps after reconnecting, going back or losing the worker", async ({
  recorder,
  shop,
}) => {
  const { page, tabId, texts } = await startSession(recorder, `${shop.shopUrl}/checkout`);
  await recorder.loseConnection(tabId);
  expect((await recorder.reconnect(tabId)).ok).toBe(true);
  await page.getByLabel("Coupon").fill("SAVE10");
  await page.goto(`${shop.shopUrl}/orders/8841`);
  await page.goBack();
  const beforeLosingWorker = [
    `Navigate to ${shop.shopUrl}/checkout`,
    "Navigate to /checkout",
    'Fill "Coupon" with "SAVE10"',
    "Navigate to /orders/8841",
    "Navigate to /checkout",
  ];
  await expect.poll(texts).toEqual(beforeLosingWorker);
  await recorder.killWorker();
  await page.getByText("Saved card ending in 4242").click();
  await page.getByRole("link", { name: "Demo Shop" }).click();
  await expect
    .poll(texts)
    .toEqual([
      ...beforeLosingWorker,
      'Click "Saved card ending in 4242"',
      'Click link "Demo Shop"',
      "Navigate to /",
    ]);
});

test("the page cannot see the recorder", async ({ recorder, shop }) => {
  const { page } = await startSession(recorder, shop.shopUrl);
  const visible = await page.evaluate(() =>
    Object.getOwnPropertyNames(globalThis).filter((name) => /qaRecorder/i.test(name)),
  );
  expect(visible).toEqual([]);
});

test("shows the latest steps and warns about frames of other sites", async ({
  panel,
  recorder,
  shop,
}) => {
  const { page } = await startSession(recorder, `${shop.shopUrl}/checkout`);
  const steps = panel.getByRole("region", { name: "Latest steps" }).getByRole("listitem");
  await expect(steps).toHaveText([`Navigate to ${shop.shopUrl}/checkout`]);
  for (const name of ["Pay now", "Pay now", "Pay now", "Pay now", "Pay now"]) {
    await click(page, name);
  }
  await expect(steps).toHaveText(Array.from({ length: 5 }, () => 'Click button "Pay now"'));
  await expect(panel.getByRole("note")).toHaveCount(0);

  await page.evaluate((url) => {
    const frame = document.createElement("iframe");
    frame.src = url;
    document.body.append(frame);
  }, `${shop.partnerUrl}/approve`);
  await expect(panel.getByRole("note")).toContainText("What happens inside it is not recorded");
});

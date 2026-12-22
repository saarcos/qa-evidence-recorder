import { expect, test } from "./session-fixture.ts";

test("captures console, errors and dialogs from start", async ({ recorder, shop }) => {
  const { page, tabId } = await recorder.openTab(shop.shopUrl);
  await page.evaluate(() => {
    console.log("before start");
  });
  const started = await recorder.start(tabId);
  if (!started.ok) throw new Error(JSON.stringify(started.error));
  const { id } = started.session;

  const evidence = async () =>
    (await recorder.events(id)).filter(({ type }) => type !== "step" && type !== "navigation");

  await page.evaluate(() => {
    console.log("Cart", { items: ["lamp", "mug"], total: 51, owner: { name: "Ana" } });
    console.log("password", "not on disk");
    void Promise.reject(new Error("no stock"));
  });
  await page.goto(`${shop.shopUrl}/checkout`);
  page.once("dialog", (dialog) => void dialog.dismiss());
  await page.getByRole("button", { name: "Empty cart" }).click();
  await page.getByRole("button", { name: "Pay now" }).click();

  await expect
    .poll(async () => (await evidence()).length, { timeout: 5_000 })
    .toBeGreaterThanOrEqual(6);
  const events = await evidence();
  expect(events).toMatchObject([
    { level: "log", text: "Cart {items: Array(2), total: 51, owner: {…}}" },
    { level: "log", text: 'password: "[REDACTED]"' },
    { level: "error", text: "Uncaught (in promise) Error: no stock" },
    { type: "dialog", kind: "confirm", message: "Remove all items?", accepted: false },
    { level: "error", text: expect.stringMatching(/status of 500.*\/api\/orders$/) },
    { level: "error", text: expect.stringMatching(/^Uncaught \(in promise\) TypeError/) },
  ]);
});

test("does not repeat messages after reconnecting to the same page", async ({ recorder, shop }) => {
  const { page, tabId } = await recorder.openTab(shop.shopUrl);
  const started = await recorder.start(tabId);
  if (!started.ok) throw new Error(JSON.stringify(started.error));
  const { id } = started.session;
  const log = (text: string) =>
    page.evaluate((message) => {
      console.log(message);
    }, text);
  const texts = async () =>
    (await recorder.events(id)).flatMap((event) => (event.type === "console" ? [event.text] : []));

  await log("one");
  await expect.poll(texts).toEqual(["one"]);
  await recorder.loseConnection(tabId);
  await log("while disconnected");
  expect((await recorder.reconnect(tabId)).ok).toBe(true);
  await log("two");
  await expect.poll(texts).toEqual(["one", "while disconnected", "two"]);
});

import { button, exportFiles, startFromPanel, stopFromPanel } from "./panel-actions.ts";
import { expect, test } from "./session-fixture.ts";

test("finishes a request and a bug that were pending when the worker was killed", async ({
  panel,
  recorder,
  shop,
}) => {
  const { page } = await recorder.openTab(`${shop.shopUrl}/checkout`);
  await startFromPanel(panel);
  const [session] = await recorder.sessions();
  const sessionId = session?.id ?? "";
  const orders = async () =>
    (await recorder.network(sessionId)).filter(({ request }) => request.url.endsWith("/orders"));

  const { promise: released, resolve: release } = Promise.withResolvers<undefined>();
  await page.route("**/api/orders", async (route) => {
    await released;
    await route.continue();
  });
  await page.getByRole("button", { name: "Pay now" }).click();
  await expect.poll(orders).toMatchObject([{ state: "pending" }]);

  const opened = page.waitForEvent("dialog");
  const clicked = page.getByRole("button", { name: "Apply coupon" }).click();
  const dialog = await opened;
  await panel.bringToFront();
  await button(panel, "Mark bug").click();
  await panel.getByLabel("Title").fill("Payment hangs");
  await expect.poll(() => recorder.bugs(sessionId)).toMatchObject([{ capture: "pending" }]);

  const firstWorker = await recorder.workerId();
  await recorder.killWorker();
  await dialog.dismiss();
  await clicked;
  release(undefined);

  await expect
    .poll(orders)
    .toMatchObject([{ state: "finished", response: { status: 500, body: { text: /rejected/ } } }]);
  await expect.poll(() => recorder.bugs(sessionId)).toMatchObject([{ capture: "taken" }]);
  expect(await recorder.workerId()).not.toBe(firstWorker);

  await expect(panel.getByLabel("Title")).toHaveValue("Payment hangs");
  await button(panel, "Save bug").click();
  await stopFromPanel(panel);

  const saved = [...(await recorder.events(sessionId)), ...(await recorder.network(sessionId))];
  expect(new Set(saved.map(({ seq }) => seq)).size).toBe(saved.length);
  const files = await exportFiles(panel);
  expect(files.has("bugs/01-payment-hangs/screenshot.png")).toBe(true);
  const report = files.get("report.md") ?? "";
  expect(report).not.toContain("Not everything was recorded");
  expect(report.split("## Timeline")[1]?.match(/POST \/api\/orders -> 500/g)).toHaveLength(1);
});

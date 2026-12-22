import { expect, test, type Recorder } from "./session-fixture.ts";

async function startSession(recorder: Recorder, url: string) {
  const { page, tabId } = await recorder.openTab(url);
  const started = await recorder.start(tabId);
  if (!started.ok) throw new Error(JSON.stringify(started.error));
  return { page, tabId, sessionId: started.session.id };
}

test("records and stops without gaps", async ({ recorder, shop }) => {
  const { sessionId } = await startSession(recorder, shop.shopUrl);
  expect(await recorder.stop()).toMatchObject({
    ok: true,
    session: { status: "stopped" },
  });
  expect(await recorder.events(sessionId)).toEqual([]);
});

test("continues after the service worker is killed", async ({ recorder, shop }) => {
  const { sessionId } = await startSession(recorder, shop.shopUrl);
  await recorder.log(sessionId, ["before"]);
  const firstWorker = await recorder.workerId();
  await recorder.killWorker();
  await recorder.log(sessionId, ["after"]);
  expect(await recorder.workerId()).not.toBe(firstWorker);
  expect(await recorder.sessions()).toMatchObject([{ id: sessionId, status: "recording" }]);
  expect(await recorder.events(sessionId)).toMatchObject([
    { seq: 1, text: "before" },
    { seq: 2, text: "after" },
  ]);
  expect((await recorder.stop()).ok).toBe(true);
});

test("continues in another tab after the recorded one is closed", async ({ recorder, shop }) => {
  const { page, sessionId } = await startSession(recorder, shop.shopUrl);
  await page.close();
  await expect
    .poll(() => recorder.sessions())
    .toMatchObject([{ id: sessionId, status: "interrupted", tabId: null }]);
  expect(await recorder.events(sessionId)).toMatchObject([{ type: "gap", reason: "tab-closed" }]);

  const { tabId } = await recorder.openTab(shop.shopUrl);
  expect(await recorder.reconnect(tabId)).toMatchObject({
    ok: true,
    session: { id: sessionId },
  });
  expect(await recorder.events(sessionId)).toMatchObject([{ resumedAt: expect.any(Number) }]);
});

test("explains that a browser page cannot be recorded", async ({ recorder }) => {
  const { tabId } = await recorder.openTab("chrome://version");
  expect(await recorder.start(tabId)).toMatchObject({
    ok: false,
    error: {
      type: "connection-failed",
      message: expect.stringMatching(/chrome:\/\//),
    },
  });
  expect(await recorder.sessions()).toEqual([]);
});

import { expect, test, type Recorder } from "./session-fixture.ts";

const PASSWORD = "e2e-password-55120";
const ACCESS_TOKEN = "demo-access-token-7f3a91";
const SESSION_COOKIE = "demo-session-cookie-c25e08";

async function startSession(recorder: Recorder, url: string) {
  const { page, tabId } = await recorder.openTab(url);
  const started = await recorder.start(tabId);
  if (!started.ok) throw new Error(JSON.stringify(started.error));
  const { id } = started.session;
  const entry = async (path: string) =>
    (await recorder.network(id)).find(({ request }) => new URL(request.url).pathname === path);
  return { page, id, entry };
}

test("records a login without leaving its secrets on disk", async ({ recorder, shop }) => {
  const { page, entry } = await startSession(recorder, `${shop.shopUrl}/login`);
  await page.getByLabel("Email").fill("tester@example.com");
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect.poll(async () => (await entry("/api/login"))?.response?.body?.kind).toBe("text");
  expect(await entry("/api/login")).toMatchObject({
    state: "finished",
    request: {
      method: "POST",
      body: { text: expect.stringContaining('"password":"[REDACTED]"') },
    },
    response: {
      status: 200,
      headers: expect.arrayContaining([
        {
          name: expect.stringMatching(/^set-cookie$/i),
          value: expect.stringMatching(/^sid=\[REDACTED:/),
        },
      ]),
      body: { text: expect.stringContaining('"access_token":"[REDACTED:') },
    },
  });

  const { disk, memory } = await recorder.stored();
  expect(disk).toContain("/api/login");
  for (const secret of [PASSWORD, ACCESS_TOKEN, SESSION_COOKIE]) expect(disk).not.toContain(secret);
  expect(memory).not.toContain(PASSWORD);
  expect(memory).toContain(ACCESS_TOKEN);
});

test("records each redirect and keeps bodies after changing site", async ({ recorder, shop }) => {
  const { page, id, entry } = await startSession(recorder, `${shop.shopUrl}/checkout`);
  await page.getByRole("button", { name: "Pay later" }).click();
  await page.waitForURL(`${shop.partnerUrl}/approve`);
  await expect
    .poll(async () => (await entry("/api/pay-later"))?.response?.body)
    .toMatchObject({ kind: "text", text: expect.stringContaining("approvalUrl") });

  await page.goto(`${shop.shopUrl}/orders/latest`);
  await expect.poll(async () => (await entry("/orders/8841"))?.state).toBe("finished");
  const hops = (await recorder.network(id)).filter(({ request }) =>
    request.url.includes("/orders/"),
  );
  expect(hops).toMatchObject([
    { hop: 0, state: "finished", response: { status: 302 } },
    { hop: 1, state: "finished", response: { status: 200 } },
  ]);
});

test("reads a response while a dialog is open", async ({ recorder, shop }) => {
  const { page, entry } = await startSession(recorder, shop.shopUrl);
  const opened = page.waitForEvent("dialog");
  const finished = page.evaluate(async () => {
    await (await fetch("/version.json")).text();
    alert("Something failed");
  });
  const dialog = await opened;
  await expect.poll(async () => (await entry("/version.json"))?.response?.body?.kind).toBe("text");
  await dialog.dismiss();
  await finished;
});

test("redacts a form that includes a file", async ({ recorder, shop }) => {
  const { page, entry } = await startSession(recorder, shop.shopUrl);
  await page.evaluate(async (password) => {
    const form = new FormData();
    form.append("password", password);
    form.append("note", "visible");
    form.append("photo", new File([new Uint8Array([0, 255, 254])], "photo.bin"));
    await fetch("/api/orders", { method: "POST", body: form });
  }, PASSWORD);
  await expect
    .poll(async () => (await entry("/api/orders"))?.request.body)
    .toMatchObject({ kind: "text", text: expect.stringMatching(/\[REDACTED\][^]*visible/) });
  expect((await recorder.stored()).disk).not.toContain(PASSWORD);
});

test("leaves an open stream pending and notes what is not recorded", async ({ recorder, shop }) => {
  const { page, id, entry } = await startSession(recorder, shop.shopUrl);
  await page.evaluate(() => {
    new EventSource("/api/order-updates");
    new WebSocket(location.origin.replace("http", "ws"));
  });
  await expect
    .poll(async () => (await recorder.sessions())[0]?.uncapturedChannels.toSorted())
    .toEqual(["eventsource", "websocket"]);
  await recorder.stop();
  expect(await recorder.sessions()).toMatchObject([{ id, status: "stopped" }]);
  expect(await entry("/api/order-updates")).toMatchObject({ state: "pending" });
});

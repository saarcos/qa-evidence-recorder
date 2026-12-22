import { expect, it, vi } from "vitest";
import type { Observation } from "@/application/ports";
import type { NetworkSignal, ReceivedResponse } from "@/core/model/network-signal";
import { consoleDraft, setup } from "./setup";

const TAB = 7;
const PASSWORD = "hunter2-not-on-disk";
const TOKEN = "opaque-access-token-91827";

const request = (requestId = "1"): NetworkSignal => ({
  type: "request",
  requestId,
  timestamp: 1,
  wallTime: 2_000,
  resourceType: "Fetch",
  bodyIsSeparate: false,
  request: {
    method: "POST",
    url: "https://a.test/login",
    headers: [],
    body: {
      kind: "text",
      mimeType: "application/json",
      text: JSON.stringify({ password: PASSWORD }),
      truncated: false,
    },
  },
});
const received: ReceivedResponse = {
  status: 200,
  statusText: "OK",
  headers: [],
  mimeType: "application/json",
  sendsExtraInfo: true,
};
const response: NetworkSignal = {
  type: "response",
  requestId: "1",
  resourceType: "Fetch",
  response: received,
};
const finished: NetworkSignal = {
  type: "finished",
  requestId: "1",
  timestamp: 2,
  observedAt: 2_001_000,
  encodedBytes: 10,
};
const text = (content: string) =>
  ({ kind: "text", mimeType: "application/json", text: content, truncated: false }) as const;

async function recording() {
  const context = setup();
  const started = await context.controller.start(TAB);
  if (!started.ok) throw new Error(started.error.type);
  const { id } = started.session;
  const observe = (observation: Observation, controller = context.controller) =>
    controller.capture({ tabId: TAB, observation });
  const receive = async (signals: NetworkSignal[], controller = context.controller) => {
    await Promise.all(signals.map((signal) => observe({ type: "network", signal }, controller)));
  };
  return { ...context, id, observe, receive };
}

it("saves one entry per request and numbers it together with the events", async () => {
  const { connection, id, observe, receive, store } = await recording();
  connection.responseBody.mockResolvedValueOnce(text('{"ok":true}'));
  await observe({ type: "event", draft: consoleDraft("before", 9_000) });
  await receive([request()]);
  await observe({ type: "event", draft: consoleDraft("after", 9_001) });
  await receive([response, finished]);
  expect(await store.networkEntries(id)).toMatchObject([
    { seq: 2, state: "finished", response: { body: { text: '{"ok":true}' } } },
  ]);
  expect((await store.events(id)).map(({ seq }) => seq)).toEqual([1, 3]);
});

it("keeps passwords out of disk and memory, and tokens out of disk", async () => {
  const { connection, id, receive, store, vault } = await recording();
  connection.responseBody.mockResolvedValueOnce(text(JSON.stringify({ access_token: TOKEN })));
  await receive([request(), response, finished]);
  const disk = JSON.stringify(await store.networkEntries(id));
  const memory = JSON.stringify(await vault.tokens(id));
  expect(disk).toContain("[REDACTED]");
  expect(disk).not.toContain(PASSWORD);
  expect(disk).not.toContain(TOKEN);
  expect(memory).not.toContain(PASSWORD);
  expect(memory).toContain(TOKEN);
});

it("leaves a request that did not finish before stop as pending", async () => {
  const { controller, id, receive, store } = await recording();
  await receive([request()]);
  await controller.stop();
  await receive([response, finished]);
  expect(await store.networkEntries(id)).toMatchObject([{ state: "pending" }]);
});

it("saves the finished request before its body arrives", async () => {
  const { connection, controller, id, receive, store } = await recording();
  const body = Promise.withResolvers<ReturnType<typeof text>>();
  connection.responseBody.mockReturnValueOnce(body.promise);
  const receiving = receive([request(), response, finished]);
  await expect
    .poll(() => store.networkEntries(id))
    .toMatchObject([{ state: "finished", response: { body: { reason: "unavailable" } } }]);
  await controller.stop();
  body.resolve(text("late"));
  await receiving;
  expect(await store.networkEntries(id)).toMatchObject([
    { response: { body: { kind: "omitted" } } },
  ]);
});

it("finishes a request that started before the worker restarted", async () => {
  const { connection, id, receive, startWorker, store } = await recording();
  await receive([request()]);
  connection.responseBody.mockResolvedValueOnce(text("[]"));
  const { controller } = startWorker();
  await receive([response, finished], controller);
  expect(await store.networkEntries(id)).toMatchObject([
    {
      seq: 1,
      state: "finished",
      durationMs: 1_000,
      response: { status: 200, body: { text: "[]" } },
    },
  ]);
});

it("adds real headers that arrive after everything else", async () => {
  const { id, receive, store } = await recording();
  await receive([request(), response, finished]);
  await receive([
    { type: "response-headers", requestId: "1", headers: [{ name: "X-Late", value: "yes" }] },
  ]);
  expect(await store.networkEntries(id)).toMatchObject([
    { response: { headers: [{ name: "X-Late" }] } },
  ]);
});

it("leaves a gap when a request cannot be saved", async () => {
  const { id, receive, store } = await recording();
  vi.spyOn(store, "save").mockRejectedValueOnce(new Error("disk full"));
  await expect(receive([request()])).rejects.toThrow("disk full");
  await receive([request("2")]);
  expect(await store.events(id)).toMatchObject([{ type: "gap", reason: "write-failed" }]);
});

it("notes each uncaptured channel once in the session", async () => {
  const { id, observe, store } = await recording();
  for (const channel of ["websocket", "eventsource", "websocket"] as const) {
    await observe({ type: "uncaptured-channel", channel });
  }
  expect(await store.session(id)).toMatchObject({
    status: "recording",
    uncapturedChannels: ["websocket", "eventsource"],
  });
});

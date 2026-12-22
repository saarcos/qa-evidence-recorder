import { describe, expect, it, vi } from "vitest";
import { RestrictedPageError, type TabObservation } from "@/application/ports";
import { createCdpClient, type DebuggerApi } from "@/platform/cdp/client";

const clock = { now: () => 5_000 };

const clientFor = (api: DebuggerApi, timeoutMs?: number) =>
  createCdpClient({
    api,
    clock,
    loadRecorder: () => Promise.resolve("recorderSource()"),
    ...(timeoutMs !== undefined && { timeoutMs }),
  });

type EventListener = Parameters<DebuggerApi["onEvent"]["addListener"]>[0];
type DetachListener = Parameters<DebuggerApi["onDetach"]["addListener"]>[0];

const FRAME_TREE = { frameTree: { frame: { id: "main", url: "https://a.test/" } } };

const answer = (method: string) =>
  Promise.resolve(method === "Page.getFrameTree" ? FRAME_TREE : {});

function fakeApi() {
  const listeners: DetachListener[] = [];
  const eventListeners: EventListener[] = [];
  const attach = vi.fn(() => Promise.resolve());
  const detach = vi.fn(() => Promise.resolve());
  const sendCommand = vi.fn<
    (target: unknown, method: string, params?: Record<string, unknown>) => Promise<object>
  >((_target, method) => answer(method));
  const api = {
    attach,
    detach,
    sendCommand,
    onEvent: { addListener: (listener: EventListener) => eventListeners.push(listener) },
    onDetach: {
      addListener: (listener: DetachListener) => listeners.push(listener),
    },
  } as unknown as DebuggerApi;
  return { api, attach, detach, sendCommand, listeners, eventListeners };
}

const never = () => new Promise<never>(() => undefined);

describe("connecting", () => {
  it("enables every capture domain and installs the recorder", async () => {
    const { api, sendCommand } = fakeApi();
    await clientFor(api).connect(1);
    expect(sendCommand.mock.calls.map(([, method]) => method).sort()).toEqual([
      "Log.enable",
      "Network.configureDurableMessages",
      "Network.enable",
      "Page.addScriptToEvaluateOnNewDocument",
      "Page.enable",
      "Page.getFrameTree",
      "Runtime.addBinding",
      "Runtime.enable",
      "Target.setAutoAttach",
    ]);
  });

  it("connects when Chrome cannot keep bodies after a navigation", async () => {
    const { api, sendCommand } = fakeApi();
    sendCommand.mockImplementation((_target, method) =>
      method === "Network.configureDurableMessages"
        ? Promise.reject(new Error("wasn't found"))
        : answer(method),
    );
    await expect(clientFor(api).connect(1)).resolves.toBeUndefined();
  });

  it("replaces a connection left by a previous attempt", async () => {
    const { api, attach, detach } = fakeApi();
    attach.mockRejectedValueOnce(new Error("Another debugger is already attached to the tab"));
    await clientFor(api).connect(1);
    expect(detach).toHaveBeenCalledOnce();
    expect(attach).toHaveBeenCalledTimes(2);
  });

  it.each(["Cannot access a chrome:// URL", "The extensions gallery cannot be scripted."])(
    "recognizes a page that Chrome protects: %s",
    async (message) => {
      const { api, attach } = fakeApi();
      attach.mockRejectedValueOnce(new Error(message));
      await expect(clientFor(api).connect(1)).rejects.toThrow(RestrictedPageError);
    },
  );

  it("keeps the explanation of any other failure", async () => {
    const { api, attach } = fakeApi();
    attach.mockRejectedValueOnce(new Error("Blocked by policy"));
    await expect(clientFor(api).connect(1)).rejects.toThrow("Blocked by policy");
  });

  it("does not stay connected when a domain does not respond", async () => {
    const { api, detach, sendCommand } = fakeApi();
    sendCommand.mockImplementation(never);
    await expect(clientFor(api, 5).connect(1)).rejects.toThrow("did not respond in 5 ms");
    expect(detach).toHaveBeenCalledOnce();
  });
});

describe("disconnecting", () => {
  it("accepts that the tab was already disconnected", async () => {
    const { api, detach } = fakeApi();
    detach.mockRejectedValueOnce(new Error("Debugger is not attached to the tab with id: 1."));
    await expect(clientFor(api).disconnect(1)).resolves.toBeUndefined();
  });

  it("reports any other failure", async () => {
    const { api, detach } = fakeApi();
    detach.mockRejectedValueOnce(new Error("Unexpected"));
    await expect(clientFor(api).disconnect(1)).rejects.toThrow("Unexpected");
  });

  it.each([
    ["target_closed", "tab-closed"],
    ["canceled_by_user", "debugger-detached"],
  ])("translates %s to %s", (chromeReason, reason) => {
    const { api, listeners } = fakeApi();
    const listener = vi.fn();
    clientFor(api).onDisconnected(listener);
    for (const notify of listeners) notify({ tabId: 1 }, chromeReason as never);
    expect(listener).toHaveBeenCalledWith({ tabId: 1, reason });
  });
});

describe("checking the connection", () => {
  it("tells a busy page from a lost connection", async () => {
    const { api, sendCommand } = fakeApi();
    const client = clientFor(api, 5);
    expect(await client.isConnected(1)).toBe(true);
    sendCommand.mockImplementationOnce(never);
    expect(await client.isConnected(1)).toBe(true);
    sendCommand.mockRejectedValueOnce(new Error("Debugger is not attached to the tab with id: 1."));
    expect(await client.isConnected(1)).toBe(false);
  });
});

describe("reading bodies", () => {
  const request = { requestId: "1", mimeType: "application/json" };

  it("returns the text of a response", async () => {
    const { api, sendCommand } = fakeApi();
    sendCommand.mockResolvedValueOnce({ body: '{"ok":true}', base64Encoded: false });
    expect(await clientFor(api).responseBody(1, request)).toMatchObject({
      kind: "text",
      text: '{"ok":true}',
    });
  });

  it("marks a body that Chrome no longer has as unavailable", async () => {
    const { api, sendCommand } = fakeApi();
    sendCommand.mockRejectedValue(new Error("No resource with given identifier found"));
    const client = clientFor(api);
    const unavailable = { kind: "omitted", reason: "unavailable" };
    expect(await client.responseBody(1, request)).toMatchObject(unavailable);
    expect(await client.requestBody(1, request)).toMatchObject(unavailable);
  });
});

describe("observing the tab", () => {
  it("translates what Chrome reports and ignores the rest", () => {
    const { api, eventListeners } = fakeApi();
    const listener = vi.fn();
    clientFor(api).onObserved(listener);
    const notify = (method: string, params: Record<string, unknown>) => {
      for (const receive of eventListeners) receive({ tabId: 1 }, method, params);
    };
    notify("Page.loadEventFired", { timestamp: 1 });
    notify("Page.javascriptDialogOpening", {
      type: "alert",
      message: "Hello",
      url: "https://a.test/",
    });
    notify("Page.javascriptDialogClosed", { result: true });
    expect(listener.mock.calls).toEqual([
      [
        {
          tabId: 1,
          observation: {
            type: "event",
            draft: {
              type: "dialog",
              at: 5_000,
              kind: "alert",
              message: "Hello",
              url: "https://a.test/",
            },
          },
        },
      ],
      [{ tabId: 1, observation: { type: "dialog-closed", accepted: true } }],
    ]);
  });
});

describe("recording steps", () => {
  const step = {
    at: 6_000,
    action: "click",
    element: "button",
    label: "Pay now",
    selector: "#pay",
    url: "https://a.test/",
  };

  async function connected() {
    const fake = fakeApi();
    const client = clientFor(fake.api);
    const listener = vi.fn<(observed: TabObservation) => void>();
    client.onObserved(listener);
    const notify = (method: string, params: Record<string, unknown>) => {
      for (const receive of fake.eventListeners) receive({ tabId: 1 }, method, params);
    };
    await client.connect(1);
    const bindingNames = () =>
      fake.sendCommand.mock.calls.flatMap(([, method, params]) =>
        method === "Runtime.addBinding" ? [String(params?.["name"])] : [],
      );
    const drafts = () => listener.mock.calls.map(([{ observation }]) => observation);
    return { ...fake, client, notify, bindingNames, drafts };
  }

  it("starts with the page that was already open", async () => {
    const { drafts } = await connected();
    expect(drafts()).toEqual([
      {
        type: "event",
        draft: { type: "navigation", at: 5_000, url: "https://a.test/", spa: false },
      },
    ]);
  });

  it("uses a new binding in each connection to silence the previous recorder", async () => {
    const { bindingNames, client } = await connected();
    await client.connect(1);
    expect(new Set(bindingNames()).size).toBe(2);
  });

  it("accepts steps only from its own binding", async () => {
    const { bindingNames, drafts, notify } = await connected();
    const payload = JSON.stringify(step);
    notify("Runtime.bindingCalled", { name: "other", payload, executionContextId: 1 });
    notify("Runtime.bindingCalled", { name: bindingNames()[0], payload, executionContextId: 1 });
    expect(drafts().slice(1)).toEqual([{ type: "event", draft: { type: "step", ...step } }]);
  });

  it("follows the main frame and ignores the others", async () => {
    const { drafts, notify } = await connected();
    const moved = (frameId: string, url: string) => {
      notify("Page.navigatedWithinDocument", { frameId, url, navigationType: "historyApi" });
    };
    moved("inner", "https://a.test/inner");
    moved("main", "https://a.test/");
    moved("main", "https://a.test/cart");
    await Promise.resolve();
    notify("Page.frameNavigated", {
      frame: { id: "inner", parentId: "main", url: "https://a.test/inner" },
    });
    notify("Page.frameNavigated", {
      frame: { id: "main", url: "https://b.test/", urlFragment: "#top" },
    });
    await vi.waitFor(() => {
      expect(drafts().slice(1)).toMatchObject([
        { draft: { url: "https://a.test/cart", spa: true } },
        { draft: { url: "https://b.test/#top", spa: false } },
      ]);
    });
  });

  it("finds the main frame again after the worker restarts", async () => {
    const { api, eventListeners } = fakeApi();
    const listener = vi.fn();
    clientFor(api).onObserved(listener);
    for (const frameId of ["inner", "main"]) {
      const event = { frameId, url: `https://a.test/${frameId}` };
      for (const receive of eventListeners) {
        receive({ tabId: 1 }, "Page.navigatedWithinDocument", event);
      }
    }
    await vi.waitFor(() => {
      expect(listener).toHaveBeenCalledOnce();
    });
    expect(listener.mock.calls[0]?.[0]).toMatchObject({
      observation: { draft: { url: "https://a.test/main" } },
    });
  });

  it("notes the frames of other sites", async () => {
    const { drafts, notify } = await connected();
    notify("Target.attachedToTarget", { targetInfo: { type: "iframe" } });
    expect(drafts().at(-1)).toEqual({
      type: "uncaptured-channel",
      channel: "cross-origin-iframe",
    });
  });
});

import { describe, expect, it, vi } from "vitest";
import { RestrictedPageError } from "@/application/ports";
import { createCdpClient, type DebuggerApi } from "@/platform/cdp/client";

const clock = { now: () => 5_000 };

type EventListener = Parameters<DebuggerApi["onEvent"]["addListener"]>[0];
type DetachListener = Parameters<DebuggerApi["onDetach"]["addListener"]>[0];

function fakeApi() {
  const listeners: DetachListener[] = [];
  const eventListeners: EventListener[] = [];
  const attach = vi.fn(() => Promise.resolve());
  const detach = vi.fn(() => Promise.resolve());
  const sendCommand = vi.fn<(target: unknown, method: string) => Promise<object>>(() =>
    Promise.resolve({}),
  );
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
  it("enables every capture domain", async () => {
    const { api, sendCommand } = fakeApi();
    await createCdpClient(api, clock).connect(1);
    expect(sendCommand.mock.calls.map(([, method]) => method).sort()).toEqual([
      "Log.enable",
      "Network.configureDurableMessages",
      "Network.enable",
      "Page.enable",
      "Runtime.enable",
    ]);
  });

  it("connects when Chrome cannot keep bodies after a navigation", async () => {
    const { api, sendCommand } = fakeApi();
    sendCommand.mockImplementation((_target, method) =>
      method === "Network.configureDurableMessages"
        ? Promise.reject(new Error("wasn't found"))
        : Promise.resolve({}),
    );
    await expect(createCdpClient(api, clock).connect(1)).resolves.toBeUndefined();
  });

  it("replaces a connection left by a previous attempt", async () => {
    const { api, attach, detach } = fakeApi();
    attach.mockRejectedValueOnce(new Error("Another debugger is already attached to the tab"));
    await createCdpClient(api, clock).connect(1);
    expect(detach).toHaveBeenCalledOnce();
    expect(attach).toHaveBeenCalledTimes(2);
  });

  it.each(["Cannot access a chrome:// URL", "The extensions gallery cannot be scripted."])(
    "recognizes a page that Chrome protects: %s",
    async (message) => {
      const { api, attach } = fakeApi();
      attach.mockRejectedValueOnce(new Error(message));
      await expect(createCdpClient(api, clock).connect(1)).rejects.toThrow(RestrictedPageError);
    },
  );

  it("keeps the explanation of any other failure", async () => {
    const { api, attach } = fakeApi();
    attach.mockRejectedValueOnce(new Error("Blocked by policy"));
    await expect(createCdpClient(api, clock).connect(1)).rejects.toThrow("Blocked by policy");
  });

  it("does not stay connected when a domain does not respond", async () => {
    const { api, detach, sendCommand } = fakeApi();
    sendCommand.mockImplementation(never);
    await expect(createCdpClient(api, clock, 5).connect(1)).rejects.toThrow(
      "did not respond in 5 ms",
    );
    expect(detach).toHaveBeenCalledOnce();
  });
});

describe("disconnecting", () => {
  it("accepts that the tab was already disconnected", async () => {
    const { api, detach } = fakeApi();
    detach.mockRejectedValueOnce(new Error("Debugger is not attached to the tab with id: 1."));
    await expect(createCdpClient(api, clock).disconnect(1)).resolves.toBeUndefined();
  });

  it("reports any other failure", async () => {
    const { api, detach } = fakeApi();
    detach.mockRejectedValueOnce(new Error("Unexpected"));
    await expect(createCdpClient(api, clock).disconnect(1)).rejects.toThrow("Unexpected");
  });

  it.each([
    ["target_closed", "tab-closed"],
    ["canceled_by_user", "debugger-detached"],
  ])("translates %s to %s", (chromeReason, reason) => {
    const { api, listeners } = fakeApi();
    const listener = vi.fn();
    createCdpClient(api, clock).onDisconnected(listener);
    for (const notify of listeners) notify({ tabId: 1 }, chromeReason as never);
    expect(listener).toHaveBeenCalledWith({ tabId: 1, reason });
  });
});

describe("checking the connection", () => {
  it("tells a busy page from a lost connection", async () => {
    const { api, sendCommand } = fakeApi();
    const client = createCdpClient(api, clock, 5);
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
    expect(await createCdpClient(api, clock).responseBody(1, request)).toMatchObject({
      kind: "text",
      text: '{"ok":true}',
    });
  });

  it("marks a body that Chrome no longer has as unavailable", async () => {
    const { api, sendCommand } = fakeApi();
    sendCommand.mockRejectedValue(new Error("No resource with given identifier found"));
    const client = createCdpClient(api, clock);
    const unavailable = { kind: "omitted", reason: "unavailable" };
    expect(await client.responseBody(1, request)).toMatchObject(unavailable);
    expect(await client.requestBody(1, request)).toMatchObject(unavailable);
  });
});

describe("observing the tab", () => {
  it("translates what Chrome reports and ignores the rest", () => {
    const { api, eventListeners } = fakeApi();
    const listener = vi.fn();
    createCdpClient(api, clock).onObserved(listener);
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

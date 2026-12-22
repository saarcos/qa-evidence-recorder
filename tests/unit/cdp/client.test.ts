import { describe, expect, it, vi } from "vitest";
import { createCdpClient, type DebuggerApi } from "@/platform/cdp/client";

type DetachListener = Parameters<DebuggerApi["onDetach"]["addListener"]>[0];

function fakeApi() {
  const listeners: DetachListener[] = [];
  const attach = vi.fn(() => Promise.resolve());
  const detach = vi.fn(() => Promise.resolve());
  const sendCommand = vi.fn<(target: unknown, method: string) => Promise<object>>(() =>
    Promise.resolve({}),
  );
  const api = {
    attach,
    detach,
    sendCommand,
    onDetach: {
      addListener: (listener: DetachListener) => listeners.push(listener),
    },
  } as unknown as DebuggerApi;
  return { api, attach, detach, sendCommand, listeners };
}

const never = () => new Promise<never>(() => undefined);

describe("connecting", () => {
  it("enables every capture domain", async () => {
    const { api, sendCommand } = fakeApi();
    await createCdpClient(api).connect(1);
    expect(sendCommand.mock.calls.map(([, method]) => method).sort()).toEqual([
      "Log.enable",
      "Network.enable",
      "Page.enable",
      "Runtime.enable",
    ]);
  });

  it("replaces a connection left by a previous attempt", async () => {
    const { api, attach, detach } = fakeApi();
    attach.mockRejectedValueOnce(new Error("Another debugger is already attached to the tab"));
    await createCdpClient(api).connect(1);
    expect(detach).toHaveBeenCalledOnce();
    expect(attach).toHaveBeenCalledTimes(2);
  });

  it("does not stay connected when a domain does not respond", async () => {
    const { api, detach, sendCommand } = fakeApi();
    sendCommand.mockImplementation(never);
    await expect(createCdpClient(api, 5).connect(1)).rejects.toThrow("did not respond in 5 ms");
    expect(detach).toHaveBeenCalledOnce();
  });
});

describe("disconnecting", () => {
  it("accepts that the tab was already disconnected", async () => {
    const { api, detach } = fakeApi();
    detach.mockRejectedValueOnce(new Error("Debugger is not attached to the tab with id: 1."));
    await expect(createCdpClient(api).disconnect(1)).resolves.toBeUndefined();
  });

  it("reports any other failure", async () => {
    const { api, detach } = fakeApi();
    detach.mockRejectedValueOnce(new Error("Unexpected"));
    await expect(createCdpClient(api).disconnect(1)).rejects.toThrow("Unexpected");
  });

  it.each([
    ["target_closed", "tab-closed"],
    ["canceled_by_user", "debugger-detached"],
  ])("translates %s to %s", (chromeReason, reason) => {
    const { api, listeners } = fakeApi();
    const listener = vi.fn();
    createCdpClient(api).onDisconnected(listener);
    for (const notify of listeners) notify({ tabId: 1 }, chromeReason as never);
    expect(listener).toHaveBeenCalledWith({ tabId: 1, reason });
  });
});

describe("checking the connection", () => {
  it("tells a busy page from a lost connection", async () => {
    const { api, sendCommand } = fakeApi();
    const client = createCdpClient(api, 5);
    expect(await client.isConnected(1)).toBe(true);
    sendCommand.mockImplementationOnce(never);
    expect(await client.isConnected(1)).toBe(true);
    sendCommand.mockRejectedValueOnce(new Error("Debugger is not attached to the tab with id: 1."));
    expect(await client.isConnected(1)).toBe(false);
  });
});

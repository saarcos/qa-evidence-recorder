import type { Browser } from "wxt/browser";
import type { BugDetails } from "@/core/model/bug";
import type { CommandResult } from "@/core/model/session-command";
import { parseMessage, type Message, type PanelRequest } from "./contract";

export type ServerRuntime = Pick<typeof Browser.runtime, "sendMessage"> & {
  onMessage: Pick<typeof Browser.runtime.onMessage, "addListener">;
};

export interface RequestHandlers {
  sync: () => Promise<void>;
  start: (tabId: number) => Promise<CommandResult>;
  reconnect: (tabId: number) => Promise<CommandResult>;
  stop: () => Promise<CommandResult>;
  setBuild: (sessionId: string, value: string) => Promise<CommandResult>;
  markBug: () => Promise<CommandResult>;
  takeScreenshot: () => Promise<CommandResult>;
  saveBug: (sessionId: string, bugId: string, details: BugDetails) => Promise<CommandResult>;
}

const isPanelClosed = (error: unknown) =>
  error instanceof Error && error.message.includes("Receiving end does not exist");

async function handle(request: PanelRequest, handlers: RequestHandlers): Promise<CommandResult> {
  switch (request.type) {
    case "sync":
      await handlers.sync();
      return { ok: true };
    case "start":
      return handlers.start(request.tabId);
    case "reconnect":
      return handlers.reconnect(request.tabId);
    case "stop":
      return handlers.stop();
    case "set-build":
      return handlers.setBuild(request.sessionId, request.value);
    case "mark-bug":
      return handlers.markBug();
    case "take-screenshot":
      return handlers.takeScreenshot();
    case "save-bug":
      return handlers.saveBug(request.sessionId, request.bugId, request.details);
  }
}

async function answer(request: PanelRequest, handlers: RequestHandlers): Promise<CommandResult> {
  try {
    const result = await handle(request, handlers);
    return result.ok ? { ok: true } : result;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, error: { type: "unexpected", message } };
  }
}

export function serveRequests(runtime: ServerRuntime, handlers: RequestHandlers): void {
  runtime.onMessage.addListener(
    (received: unknown, _sender, respond: (result: CommandResult) => void) => {
      const message = parseMessage(received);
      if (!message) {
        respond({ ok: false, error: { type: "invalid-message" } });
        return false;
      }
      if (message.type === "session-changed") return false;
      void answer(message, handlers).then(respond);
      return true;
    },
  );
}

export async function announceSessionChange(
  runtime: Pick<ServerRuntime, "sendMessage">,
): Promise<void> {
  try {
    await runtime.sendMessage<Message>({ type: "session-changed" });
  } catch (error) {
    if (!isPanelClosed(error)) throw error;
  }
}

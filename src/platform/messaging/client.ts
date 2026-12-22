import type { Browser } from "wxt/browser";
import type { CommandResult, SessionCommand } from "@/core/model/session-command";
import { parseMessage, type PanelRequest } from "./contract";

export type ClientRuntime = Pick<typeof Browser.runtime, "sendMessage"> & {
  onMessage: Pick<typeof Browser.runtime.onMessage, "addListener">;
};

export interface SessionClient {
  sync: () => Promise<CommandResult>;
  send: (command: SessionCommand) => Promise<CommandResult>;
  onSessionChanged: (listener: () => void) => void;
}

export function createSessionClient(runtime: ClientRuntime): SessionClient {
  async function request(message: PanelRequest): Promise<CommandResult> {
    try {
      return await runtime.sendMessage<PanelRequest, CommandResult>(message);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { ok: false, error: { type: "unexpected", message } };
    }
  }

  return {
    sync: () => request({ type: "sync" }),
    send: request,
    onSessionChanged(listener) {
      runtime.onMessage.addListener((message: unknown) => {
        if (parseMessage(message)?.type === "session-changed") listener();
      });
    },
  };
}

import type { Browser } from "wxt/browser";
import type { BugDetails } from "@/core/model/bug";
import type { ManualScript, ScriptSource } from "@/core/model/script";
import type { CommandResult } from "@/core/model/session-command";
import type { StepCorrection } from "@/core/model/step-correction";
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
  deleteBug: (sessionId: string, bugId: string) => Promise<CommandResult>;
  correctStep: (
    sessionId: string,
    stepId: string,
    correction: StepCorrection,
  ) => Promise<CommandResult>;
  deleteStep: (sessionId: string, stepId: string) => Promise<CommandResult>;
  runScript: (source: ScriptSource) => Promise<CommandResult>;
  addScript: (sessionId: string, script: ManualScript) => Promise<CommandResult>;
  linkScript: (
    sessionId: string,
    bugId: string,
    scriptId: string,
    linked: boolean,
  ) => Promise<CommandResult>;
  deleteScript: (sessionId: string, scriptId: string) => Promise<CommandResult>;
  deleteScreenshot: (sessionId: string, screenshotId: string) => Promise<CommandResult>;
  deleteSession: (sessionId: string) => Promise<CommandResult>;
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
    case "delete-bug":
      return handlers.deleteBug(request.sessionId, request.bugId);
    case "correct-step":
      return handlers.correctStep(request.sessionId, request.stepId, request.correction);
    case "delete-step":
      return handlers.deleteStep(request.sessionId, request.stepId);
    case "run-script":
      return handlers.runScript(request.source);
    case "add-script":
      return handlers.addScript(request.sessionId, request.script);
    case "link-script":
      return handlers.linkScript(
        request.sessionId,
        request.bugId,
        request.scriptId,
        request.linked,
      );
    case "delete-script":
      return handlers.deleteScript(request.sessionId, request.scriptId);
    case "delete-screenshot":
      return handlers.deleteScreenshot(request.sessionId, request.screenshotId);
    case "delete-session":
      return handlers.deleteSession(request.sessionId);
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

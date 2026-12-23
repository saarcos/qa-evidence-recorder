import { browser } from "wxt/browser";
import { startBackground } from "@/entrypoints/background/start";

export type HarnessRequest =
  | { type: "start" | "reconnect" | "lose-connection"; tabId: number }
  | { type: "stop" | "sessions" | "worker-id" }
  | { type: "log"; sessionId: string; texts: string[] }
  | { type: "events" | "network" | "bugs"; sessionId: string };

const workerId = crypto.randomUUID();
const { controller, pipeline, store } = startBackground();

function handle(request: HarnessRequest): Promise<unknown> {
  switch (request.type) {
    case "start":
      return controller.start(request.tabId);
    case "reconnect":
      return controller.reconnect(request.tabId);
    case "lose-connection":
      return browser.debugger
        .detach({ tabId: request.tabId })
        .then(() =>
          controller.handleDisconnection({ tabId: request.tabId, reason: "debugger-detached" }),
        );
    case "stop":
      return controller.stop();
    case "sessions":
      return store.sessions();
    case "worker-id":
      return Promise.resolve(workerId);
    case "events":
      return store.events(request.sessionId);
    case "bugs":
      return store.bugs(request.sessionId);
    case "network":
      return store.networkEntries(request.sessionId);
    case "log":
      return Promise.all(
        request.texts.map((text) =>
          pipeline.write(request.sessionId, {
            drafts: [{ type: "console", at: Date.now(), level: "log", text }],
          }),
        ),
      );
  }
}

browser.runtime.onConnect.addListener((port) => {
  port.onMessage.addListener((request: HarnessRequest) => {
    handle(request).then(
      (answer) => {
        port.postMessage({ answer });
      },
      (error: unknown) => {
        port.postMessage({ error: String(error) });
      },
    );
  });
});

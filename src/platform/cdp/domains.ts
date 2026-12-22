import { MAX_BODY_BYTES } from "@/core/normalize/body";
import type { CdpTarget, SendCommand } from "./client";

const CAPTURE_DOMAINS = ["Page.enable", "Runtime.enable", "Log.enable"] as const;
const DURABLE_BUFFERS = {
  maxTotalBufferSize: 50 * MAX_BODY_BYTES,
  maxResourceBufferSize: 5 * MAX_BODY_BYTES,
};

async function keepBodiesAfterNavigation(send: SendCommand, target: CdpTarget): Promise<boolean> {
  try {
    await send(target, "Network.configureDurableMessages", DURABLE_BUFFERS);
    return true;
  } catch {
    return false;
  }
}

export async function enableCaptureDomains(send: SendCommand, target: CdpTarget): Promise<void> {
  await Promise.all([
    ...CAPTURE_DOMAINS.map((method) => send(target, method)),
    send(target, "Network.enable", { maxPostDataSize: MAX_BODY_BYTES }),
    keepBodiesAfterNavigation(send, target),
    send(target, "Target.setAutoAttach", {
      autoAttach: true,
      waitForDebuggerOnStart: false,
      flatten: true,
      filter: [{ type: "iframe" }],
    }),
  ]);
}

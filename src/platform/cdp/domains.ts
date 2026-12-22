import type { CdpTarget, SendCommand } from "./client";

const CAPTURE_DOMAINS = ["Page.enable", "Runtime.enable", "Log.enable", "Network.enable"] as const;

export async function enableCaptureDomains(send: SendCommand, target: CdpTarget): Promise<void> {
  await Promise.all(CAPTURE_DOMAINS.map((method) => send(target, method)));
}

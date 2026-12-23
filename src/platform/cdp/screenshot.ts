import type { SendCommand } from "./client";

export async function captureScreenshot(send: SendCommand, tabId: number): Promise<Blob> {
  const { data } = await send({ tabId }, "Page.captureScreenshot", { format: "png" });
  const bytes = Uint8Array.from(atob(data), (character) => character.charCodeAt(0));
  return new Blob([bytes], { type: "image/png" });
}

import { BINDING_NAME_KEY } from "@/core/model/recorded-step";
import type { CdpTarget, SendCommand } from "./client";

const WORLD_NAME = "qa-evidence-recorder";
const BINDING_PREFIX = "qaRecorder_";

export const isRecorderBinding = (name: string) => name.startsWith(BINDING_PREFIX);

export async function installRecorder(
  send: SendCommand,
  target: CdpTarget,
  script: string,
): Promise<void> {
  const name = BINDING_PREFIX + crypto.randomUUID();
  await send(target, "Runtime.addBinding", { name, executionContextName: WORLD_NAME });
  await send(target, "Page.addScriptToEvaluateOnNewDocument", {
    source: `globalThis.${BINDING_NAME_KEY} = ${JSON.stringify(name)};\n${script}`,
    worldName: WORLD_NAME,
    runImmediately: true,
  });
}

import type { ScriptOutcome } from "@/core/model/script";
import {
  isSerializable,
  MAX_SERIALIZED_LENGTH,
  resultText,
  scriptErrorText,
} from "@/core/normalize/script";
import type { SendCommand } from "./client";

export const SCRIPT_TIMEOUT_MS = 10_000;

const OBJECT_GROUP = "qa-evidence-recorder-script";

function serialize(this: unknown, limit: number): string | number | null {
  const text = JSON.stringify(this, null, 2) as string | undefined;
  if (text === undefined) return null;
  return text.length > limit ? text.length : text;
}

async function serialized(send: SendCommand, tabId: number, objectId: string): Promise<unknown> {
  try {
    const { result, exceptionDetails } = await send({ tabId }, "Runtime.callFunctionOn", {
      objectId,
      functionDeclaration: serialize.toString(),
      arguments: [{ value: MAX_SERIALIZED_LENGTH }],
      returnByValue: true,
      silent: true,
    });
    return exceptionDetails ? null : result.value;
  } catch {
    return null;
  }
}

export async function evaluateScript(
  send: SendCommand,
  sendScript: SendCommand,
  tabId: number,
  code: string,
): Promise<ScriptOutcome> {
  const { result, exceptionDetails } = await sendScript({ tabId }, "Runtime.evaluate", {
    expression: code,
    replMode: true,
    awaitPromise: true,
    includeCommandLineAPI: true,
    userGesture: true,
    generatePreview: true,
    objectGroup: OBJECT_GROUP,
    timeout: SCRIPT_TIMEOUT_MS,
  });
  if (exceptionDetails) return { error: scriptErrorText(exceptionDetails) };
  const value =
    isSerializable(result) && result.objectId !== undefined
      ? await serialized(send, tabId, result.objectId)
      : null;
  return { result: resultText(result, value) };
}

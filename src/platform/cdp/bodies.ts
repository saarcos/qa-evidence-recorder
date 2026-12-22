import type { BodyRequest } from "@/application/ports";
import type { CapturedBody } from "@/core/model/network";
import { capturedBody, omittedBody, type RawBody } from "@/core/normalize/body";
import type { CdpTarget, SendCommand } from "./client";

async function captured(mimeType: string, read: () => Promise<RawBody>): Promise<CapturedBody> {
  try {
    return capturedBody(await read(), mimeType);
  } catch {
    return omittedBody(mimeType, "unavailable");
  }
}

export const readRequestBody = (
  send: SendCommand,
  target: CdpTarget,
  { requestId, mimeType }: BodyRequest,
) =>
  captured(mimeType, async () => {
    const { postData, base64Encoded } = await send(target, "Network.getRequestPostData", {
      requestId,
    });
    return { content: postData, base64Encoded };
  });

export const readResponseBody = (
  send: SendCommand,
  target: CdpTarget,
  { requestId, mimeType }: BodyRequest,
) =>
  captured(mimeType, async () => {
    const { body, base64Encoded } = await send(target, "Network.getResponseBody", { requestId });
    return { content: body, base64Encoded };
  });

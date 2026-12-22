import type { CapturedBody, Header, NetworkEntry } from "../model/network";
import { PERMANENT_MARKER, type RecoverableToken } from "./markers";
import { createScrubber } from "./scrubber";

export interface RestoredEntry {
  entry: NetworkEntry;
  missingTokenIds: string[];
}

const RESTORABLE = /"\[REDACTED:([a-z0-9-]+)#\]"|\[REDACTED:([a-z0-9-]+)\]/g;

export function restorableTokens(
  tokens: readonly RecoverableToken[],
  extraKeys: readonly string[],
): Map<string, string> {
  const { labelled } = createScrubber({ extraKeys, createId: () => "restorable" });
  return new Map(
    tokens.map(({ id, value }) => [
      id,
      labelled("token", value) === PERMANENT_MARKER ? PERMANENT_MARKER : value,
    ]),
  );
}

export function restoreNetworkEntry(
  entry: NetworkEntry,
  tokensById: ReadonlyMap<string, string>,
): RestoredEntry {
  const missing = new Set<string>();

  const restore = (value: string) =>
    value.replace(RESTORABLE, (marker, numberId?: string, textId?: string) => {
      const id = numberId ?? textId ?? "";
      const token = tokensById.get(id);
      if (token === undefined) missing.add(id);
      return token ?? marker;
    });
  const headers = (list: Header[]) =>
    list.map(({ name, value }) => ({ name, value: restore(value) }));
  const body = (captured: CapturedBody) =>
    captured.kind === "text" ? { ...captured, text: restore(captured.text) } : captured;

  const { request, response } = entry;
  const restored: NetworkEntry = {
    ...entry,
    request: {
      ...request,
      url: restore(request.url),
      headers: headers(request.headers),
      ...(request.body && { body: body(request.body) }),
    },
    ...(response && {
      response: {
        ...response,
        headers: headers(response.headers),
        ...(response.body && { body: body(response.body) }),
      },
    }),
  };
  return { entry: restored, missingTokenIds: [...missing] };
}

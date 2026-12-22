import type { ProtocolMapping } from "devtools-protocol/types/protocol-mapping";

type RequestEvent = ProtocolMapping.Events["Network.requestWillBeSent"][0];
type LogEvent = ProtocolMapping.Events["Log.entryAdded"][0];

export const OWN_SCRIPT_URL = "qa-evidence-recorder://environment";

const isOwnRequest = ({ initiator }: RequestEvent) =>
  initiator.stack?.callFrames.some(({ url }) => url === OWN_SCRIPT_URL) ?? false;

function requestIdOf(method: string, params: object): string | undefined {
  if (method === "Log.entryAdded") return (params as LogEvent).entry.networkRequestId;
  return "requestId" in params && typeof params.requestId === "string"
    ? params.requestId
    : undefined;
}

export function createOwnTrafficFilter(): (method: string, params: object) => boolean {
  const ownRequests = new Set<string>();
  return (method, params) => {
    if (method === "Log.entryAdded" && (params as LogEvent).entry.url === OWN_SCRIPT_URL) {
      return true;
    }
    const requestId = requestIdOf(method, params);
    if (requestId === undefined) return false;
    if (method === "Network.requestWillBeSent" && isOwnRequest(params as RequestEvent)) {
      ownRequests.add(requestId);
    }
    return ownRequests.has(requestId);
  };
}

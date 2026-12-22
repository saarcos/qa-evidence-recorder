import type Protocol from "devtools-protocol";

const MS_PER_SECOND = 1_000;

type NetworkMoment = Pick<Protocol.Network.RequestWillBeSentEvent, "timestamp" | "wallTime">;

export function clockOffsetMs({ timestamp, wallTime }: NetworkMoment): number {
  return (wallTime - timestamp) * MS_PER_SECOND;
}

export function epochMs(timestamp: number, offsetMs: number): number {
  return timestamp * MS_PER_SECOND + offsetMs;
}

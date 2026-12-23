import type Protocol from "devtools-protocol";
import { remoteObjectText } from "./remote-object";

type RemoteObject = Protocol.Runtime.RemoteObject;

export const MAX_SERIALIZED_LENGTH = 1_000_000;

export const isSerializable = ({ type, subtype, objectId }: RemoteObject) =>
  type === "object" && objectId !== undefined && (subtype === undefined || subtype === "array");

export function resultText(result: RemoteObject, serialized: unknown): string {
  if (typeof serialized === "number") return tooLong(serialized);
  return limited(typeof serialized === "string" ? serialized : remoteObjectText(result));
}

export const scriptErrorText = ({ text, exception }: Protocol.Runtime.ExceptionDetails): string =>
  limited(exception ? remoteObjectText(exception) : text);

const tooLong = (length: number) =>
  `The result has ${String(length)} characters, too many to save.`;

const limited = (text: string) =>
  text.length > MAX_SERIALIZED_LENGTH ? tooLong(text.length) : text;

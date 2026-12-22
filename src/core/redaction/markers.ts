export const PERMANENT_MARKER = "[REDACTED]";

export const MARKER_SOURCE = "\\[REDACTED(?::[a-z0-9-]+#?)?\\]";

const WHOLE_MARKER = new RegExp(`^${MARKER_SOURCE}$`);

export interface RecoverableToken {
  id: string;
  value: string;
}

export function isMarker(value: string): boolean {
  return WHOLE_MARKER.test(value);
}

export function textMarker(id: string): string {
  return `[REDACTED:${id}]`;
}

export function jsonNumberMarker(id: string): string {
  return `"[REDACTED:${id}#]"`;
}

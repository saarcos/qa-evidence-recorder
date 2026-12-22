const NON_TEXT_INPUTS = new Set([
  "button",
  "submit",
  "reset",
  "image",
  "checkbox",
  "radio",
  "file",
  "hidden",
]);

export type TextField = HTMLInputElement | HTMLTextAreaElement | HTMLElement;

export function textFieldFrom(target: EventTarget | null): TextField | null {
  if (target instanceof HTMLInputElement) return NON_TEXT_INPUTS.has(target.type) ? null : target;
  if (target instanceof HTMLTextAreaElement) return target;
  if (!(target instanceof HTMLElement) || !target.isContentEditable) return null;
  let host = target;
  while (host.parentElement?.isContentEditable) host = host.parentElement;
  return host;
}

export function fieldValue(field: TextField): string {
  if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) return field.value;
  return field.innerText.trim();
}

export function acceptsText(field: TextField): boolean {
  if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
    return !field.readOnly && !field.disabled;
  }
  return true;
}

export const isMultiline = (field: TextField) => !(field instanceof HTMLInputElement);

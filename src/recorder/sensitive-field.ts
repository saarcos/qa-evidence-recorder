import { accessibleName } from "./describe-element";
import { testId } from "./selector";

const SENSITIVE_AUTOCOMPLETE = /(?:^|\s)(?:current-password|new-password|one-time-code|cc-\S+)/i;
const SENSITIVE_NAME = new RegExp(
  [
    "password|passwd|passcode|passphrase|contrasena",
    "\\b(?:pass|pwd|clave|otp|pin|cvv|cvc|csc)\\b",
    "\\b(?:card|cc) ?(?:number|num|no)\\b|credit card|numero de (?:la )?tarjeta",
    "(?:security|verification|one ?time) ?code|codigo de (?:seguridad|verificacion)",
  ].join("|"),
);

const words = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ");

export interface SensitiveFields {
  remember: (element: Element) => void;
  includes: (element: Element) => boolean;
}

export function createSensitiveFields(): SensitiveFields {
  const onceHidden = new WeakSet<Element>();

  const remember = (element: Element) => {
    onceHidden.add(element);
  };

  return {
    remember,
    includes(element) {
      if (element instanceof HTMLInputElement && element.type === "password") remember(element);
      if (onceHidden.has(element)) return true;
      if (SENSITIVE_AUTOCOMPLETE.test(element.getAttribute("autocomplete") ?? "")) return true;
      const names = [
        element.getAttribute("name"),
        element.id,
        element.getAttribute("placeholder"),
        testId(element),
        accessibleName(element),
      ];
      return names.some((name) => name !== null && SENSITIVE_NAME.test(words(name)));
    },
  };
}

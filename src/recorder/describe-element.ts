import type { StepElement } from "@/core/model/events";
import { textFieldFrom } from "./fields";
import { selectorFor, testId } from "./selector";

export interface ElementDescription {
  element: StepElement;
  label: string;
  selector: string;
}

const MAX_LABEL_LENGTH = 80;
const CONTROLS = "input, select, textarea, button, [contenteditable]";

const ELEMENTS_BY_ROLE = new Map<string, StepElement>([
  ["button", "button"],
  ["link", "link"],
  ["tab", "tab"],
  ["menuitem", "menu item"],
  ["menuitemcheckbox", "menu item"],
  ["menuitemradio", "menu item"],
  ["option", "option"],
  ["treeitem", "option"],
  ["checkbox", "checkbox"],
  ["radio", "radio"],
  ["switch", "switch"],
]);

const oneLine = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim();

const shortened = (text: string) =>
  text.length > MAX_LABEL_LENGTH ? `${text.slice(0, MAX_LABEL_LENGTH - 1).trimEnd()}…` : text;

const isInputButton = (element: Element): element is HTMLInputElement =>
  element instanceof HTMLInputElement && ["button", "submit", "reset"].includes(element.type);

export function elementKind(element: Element): StepElement {
  const byRole = ELEMENTS_BY_ROLE.get(element.getAttribute("role") ?? "");
  if (byRole) return byRole;
  if (element.matches("a[href], area[href]")) return "link";
  if (element.matches("button, summary, input[type=image]") || isInputButton(element)) {
    return "button";
  }
  if (element.matches("input[type=checkbox]")) return "checkbox";
  if (element.matches("input[type=radio]")) return "radio";
  if (element instanceof HTMLFormElement) return "form";
  if (element.matches("input, select, textarea") || textFieldFrom(element)) return "field";
  return "element";
}

function referencedText(element: Element): string {
  const root = element.getRootNode();
  if (!(root instanceof Document || root instanceof ShadowRoot)) return "";
  const ids = oneLine(element.getAttribute("aria-labelledby")).split(" ").filter(Boolean);
  return oneLine(ids.map((id) => root.getElementById(id)?.textContent).join(" "));
}

function labelText(element: Element): string {
  const labels =
    "labels" in element ? (element.labels as NodeListOf<HTMLLabelElement> | null) : null;
  const texts = [...(labels ?? [])].map((label) => {
    const copy = label.cloneNode(true) as HTMLElement;
    for (const control of copy.querySelectorAll(CONTROLS)) control.remove();
    return copy.textContent;
  });
  return oneLine(texts.join(" "));
}

function visibleText(element: Element, kind: StepElement): string {
  if (isInputButton(element)) return oneLine(element.value);
  if (kind === "field" || !(element instanceof HTMLElement)) return "";
  const text = oneLine(element.innerText);
  if (kind === "element" && text.length > MAX_LABEL_LENGTH) return "";
  return text;
}

function imageText(element: Element): string {
  const image = element.matches("[alt]") ? element : element.querySelector("img[alt]");
  return (
    oneLine(image?.getAttribute("alt")) ||
    oneLine(element.querySelector("svg title")?.textContent) ||
    oneLine(element.getAttribute("title"))
  );
}

export function accessibleName(element: Element): string {
  return (
    oneLine(element.getAttribute("aria-label")) || referencedText(element) || labelText(element)
  );
}

function submitButtonText(form: HTMLFormElement): string {
  const button = [...form.elements].find((control) =>
    control.matches("button:not([type=button], [type=reset]), input[type=submit]"),
  );
  return button ? accessibleName(button) || visibleText(button, "button") : "";
}

export function describeElement(target: Element): ElementDescription {
  const element = elementKind(target);
  const selector = selectorFor(target);
  const label =
    accessibleName(target) ||
    (target instanceof HTMLFormElement
      ? submitButtonText(target)
      : visibleText(target, element) || imageText(target)) ||
    oneLine(target.getAttribute("placeholder")) ||
    testId(target) ||
    selector;
  return { element, label: shortened(label), selector };
}

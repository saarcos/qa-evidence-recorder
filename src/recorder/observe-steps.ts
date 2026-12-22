import { HIDDEN_VALUE, type StepAction } from "@/core/model/events";
import type { RecordedStep } from "@/core/model/recorded-step";
import { describeElement, elementKind } from "./describe-element";
import { acceptsText, fieldValue, isMultiline, textFieldFrom, type TextField } from "./fields";
import { createSensitiveFields } from "./sensitive-field";

const MAX_VALUE_LENGTH = 1_000;
const CHOICE_INPUTS = "input[type=checkbox], input[type=radio], input[type=file]";
const ENTER_CLICKS =
  "button, summary, a[href], input[type=button], input[type=submit], input[type=reset], input[type=image]";

const elementsIn = (event: Event) =>
  event.composedPath().filter((target): target is Element => target instanceof Element);

function clickTarget(event: Event): Element | null {
  const path = elementsIn(event);
  return (
    path.find((element) => element.matches("label") || elementKind(element) !== "element") ??
    path.find((element) => element instanceof HTMLElement) ??
    null
  );
}

function isRecordedByItsChange(element: Element): boolean {
  if (element instanceof HTMLLabelElement) return element.control !== null;
  if (element instanceof HTMLFormElement) return false;
  if (element.matches(CHOICE_INPUTS) || element instanceof HTMLSelectElement) return true;
  const field = textFieldFrom(element);
  return field !== null && acceptsText(field);
}

export function observeSteps(page: Window, report: (step: RecordedStep) => void): void {
  const sensitive = createSensitiveFields();
  const reportedValues = new WeakMap<TextField, string>();
  let editing: TextField | null = null;
  let gestureReported = false;

  function record(action: StepAction, target: Element, value?: string): void {
    const shown =
      value !== undefined && value !== "" && sensitive.includes(target) ? HIDDEN_VALUE : value;
    report({
      at: Date.now(),
      action,
      ...describeElement(target),
      ...(shown !== undefined && { value: shown.slice(0, MAX_VALUE_LENGTH) }),
      url: page.location.href,
    });
  }

  function recordValue(field: TextField, value: string): void {
    if (reportedValues.get(field) === value) return;
    reportedValues.set(field, value);
    record("fill", field, value);
  }

  function finishEditing(): void {
    if (!editing) return;
    const field = editing;
    editing = null;
    recordValue(field, fieldValue(field));
  }

  function recordEnterIfHandled(event: KeyboardEvent, field: TextField): void {
    const value = fieldValue(field);
    setTimeout(() => {
      if (!event.defaultPrevented) return;
      editing = null;
      recordValue(field, value);
      record("press-enter", field);
      reportedValues.set(field, fieldValue(field));
    });
  }

  function onKeyDown(event: KeyboardEvent): void {
    gestureReported = false;
    if (event.repeat || event.isComposing) return;
    if (event.key !== "Enter" && event.key !== "Escape") return;
    const [target] = elementsIn(event);
    if (!target) return;
    const field = textFieldFrom(target);
    if (event.key === "Escape") {
      finishEditing();
      record("press-escape", field ?? target);
      return;
    }
    if (field && isMultiline(field)) {
      recordEnterIfHandled(event, field);
      return;
    }
    if (target.matches(ENTER_CLICKS)) return;
    finishEditing();
    record("press-enter", field ?? target);
    gestureReported = true;
  }

  function onClick(event: MouseEvent): void {
    finishEditing();
    const target = clickTarget(event);
    if (!target || isRecordedByItsChange(target)) return;
    if (gestureReported && event.detail === 0) return;
    gestureReported = true;
    record("click", target);
  }

  function onChange(event: Event): void {
    const [target] = elementsIn(event);
    if (target instanceof HTMLSelectElement) {
      const chosen = [...target.selectedOptions].map(({ label }) => label.trim());
      record("select", target, chosen.join(", "));
    } else if (target instanceof HTMLInputElement && target.type === "checkbox") {
      record(target.checked ? "check" : "uncheck", target);
    } else if (target instanceof HTMLInputElement && target.type === "radio") {
      record("select", target);
    } else if (target instanceof HTMLInputElement && target.type === "file") {
      record("choose-file", target, [...(target.files ?? [])].map(({ name }) => name).join(", "));
    } else {
      finishEditing();
    }
  }

  function onInput(event: Event): void {
    const field = textFieldFrom(elementsIn(event)[0] ?? null);
    if (!field) return;
    if (editing !== field) finishEditing();
    editing = field;
    sensitive.includes(field);
  }

  function onFocusIn(event: Event): void {
    const field = textFieldFrom(elementsIn(event)[0] ?? null);
    if (field && field !== editing) reportedValues.set(field, fieldValue(field));
  }

  function onSubmit(event: Event): void {
    if (gestureReported) return;
    finishEditing();
    const form = elementsIn(event)[0];
    if (form) record("submit", form);
  }

  function listen<Name extends keyof WindowEventMap>(
    name: Name,
    listener: (event: WindowEventMap[Name]) => void,
  ): void {
    page.addEventListener(
      name,
      (event) => {
        if (event.isTrusted) listener(event);
      },
      { capture: true, passive: true },
    );
  }

  listen("pointerdown", () => {
    gestureReported = false;
  });
  listen("keydown", onKeyDown);
  listen("click", onClick);
  listen("change", onChange);
  listen("input", onInput);
  listen("focusin", onFocusIn);
  listen("focusout", finishEditing);
  listen("submit", onSubmit);
  listen("beforeunload", finishEditing);

  new MutationObserver((changes) => {
    for (const { target, oldValue } of changes) {
      if (oldValue === "password" && target instanceof Element) sensitive.remember(target);
    }
  }).observe(page.document, {
    subtree: true,
    attributeFilter: ["type"],
    attributeOldValue: true,
  });
}

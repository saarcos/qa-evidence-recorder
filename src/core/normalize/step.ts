import type Protocol from "devtools-protocol";
import type { EventDraft } from "../model/draft";
import { STEP_ACTIONS, STEP_ELEMENTS } from "../model/events";

type StepDraft = Extract<EventDraft, { type: "step" }>;

const isOneOf = <T extends string>(allowed: readonly T[], value: unknown): value is T =>
  allowed.some((item) => item === value);

function parse(payload: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(payload);
    return typeof parsed === "object" && parsed !== null ? { ...parsed } : null;
  } catch {
    return null;
  }
}

export function stepDraft({ payload }: Protocol.Runtime.BindingCalledEvent): StepDraft | null {
  const { at, action, element, label, selector, value, url } = parse(payload) ?? {};
  if (
    typeof at !== "number" ||
    !isOneOf(STEP_ACTIONS, action) ||
    !isOneOf(STEP_ELEMENTS, element) ||
    typeof label !== "string" ||
    typeof selector !== "string" ||
    typeof url !== "string" ||
    (value !== undefined && typeof value !== "string")
  ) {
    return null;
  }
  return {
    type: "step",
    at,
    action,
    element,
    label,
    selector,
    url,
    ...(value !== undefined && { value }),
  };
}

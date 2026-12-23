import { HIDDEN_VALUE, type StepEvent } from "./events";

export const MAX_STEP_TEXT_LENGTH = 2_000;

export interface StepCorrection {
  label: string;
  value?: string;
}

export const hasEditableLabel = ({ action }: StepEvent) => action !== "press-escape";

export const hasEditableValue = ({ value }: StepEvent) => Boolean(value) && value !== HIDDEN_VALUE;

export function correctStep(step: StepEvent, { label, value }: StepCorrection): StepEvent {
  return {
    ...step,
    ...(hasEditableLabel(step) && { label }),
    ...(value !== undefined && hasEditableValue(step) && { value }),
  };
}

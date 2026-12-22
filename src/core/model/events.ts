interface BaseEvent {
  id: string;
  sessionId: string;
  seq: number;
  at: number;
}

export const STEP_ACTIONS = [
  "click",
  "fill",
  "select",
  "check",
  "uncheck",
  "choose-file",
  "submit",
  "press-enter",
  "press-escape",
] as const;

export type StepAction = (typeof STEP_ACTIONS)[number];

export const STEP_ELEMENTS = [
  "button",
  "link",
  "tab",
  "menu item",
  "option",
  "checkbox",
  "radio",
  "switch",
  "field",
  "form",
  "element",
] as const;

export type StepElement = (typeof STEP_ELEMENTS)[number];

export const HIDDEN_VALUE = "[hidden]";

export type ConsoleLevel = "debug" | "log" | "info" | "warning" | "error";

export type DialogKind = "alert" | "confirm" | "prompt" | "beforeunload";

export type GapReason = "debugger-detached" | "tab-closed" | "worker-restarted" | "write-failed";

export interface StepEvent extends BaseEvent {
  type: "step";
  action: StepAction;
  element: StepElement;
  label: string;
  selector: string;
  value?: string;
  url: string;
}

export interface NavigationEvent extends BaseEvent {
  type: "navigation";
  url: string;
  spa: boolean;
}

export interface ConsoleEvent extends BaseEvent {
  type: "console";
  level: ConsoleLevel;
  text: string;
  stack?: string;
}

export interface DialogEvent extends BaseEvent {
  type: "dialog";
  kind: DialogKind;
  message: string;
  accepted?: boolean;
  url: string;
}

export interface ScriptEvent extends BaseEvent {
  type: "script";
  name?: string;
  code: string;
  origin: "panel" | "manual";
  result?: string;
  error?: string;
  durationMs?: number;
  url: string;
}

export interface GapEvent extends BaseEvent {
  type: "gap";
  reason: GapReason;
  resumedAt?: number;
}

export type SessionEvent =
  | StepEvent
  | NavigationEvent
  | ConsoleEvent
  | DialogEvent
  | ScriptEvent
  | GapEvent;

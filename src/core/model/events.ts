interface BaseEvent {
  id: string;
  sessionId: string;
  seq: number;
  at: number;
}

export type StepAction = "click" | "change" | "submit" | "key";

export type ConsoleLevel = "debug" | "log" | "info" | "warning" | "error";

export type DialogKind = "alert" | "confirm" | "prompt" | "beforeunload";

export type GapReason = "debugger-detached" | "tab-closed" | "worker-restarted" | "write-failed";

export interface StepEvent extends BaseEvent {
  type: "step";
  action: StepAction;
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

import type { StepEvent } from "./events";

export type RecordedStep = Omit<StepEvent, "id" | "sessionId" | "seq" | "type">;

export const BINDING_NAME_KEY = "qaRecorderBinding";

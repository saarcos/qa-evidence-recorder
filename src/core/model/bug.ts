export const SEVERITIES = ["low", "medium", "high", "critical"] as const;

export type Severity = (typeof SEVERITIES)[number];

export type CaptureState = "pending" | "taken" | "failed";

export const MAX_TITLE_LENGTH = 200;
export const MAX_DETAIL_LENGTH = 10_000;

export interface BugDetails {
  title: string;
  severity: Severity;
  summary?: string;
  actual?: string;
  expected?: string;
  acceptanceCriteria?: string;
}

export interface Bug extends BugDetails {
  id: string;
  sessionId: string;
  status: "draft" | "ready";
  markedAt: number;
  url: string;
  capture: CaptureState;
  dialogMessage?: string;
  screenshotIds: string[];
  scriptIds: string[];
}

export interface Screenshot {
  id: string;
  sessionId: string;
  takenAt: number;
  url: string;
  image: Blob;
}

export type Severity = "low" | "medium" | "high" | "critical";

export interface Bug {
  id: string;
  sessionId: string;
  status: "draft" | "ready";
  markedAt: number;
  url: string;
  title: string;
  summary?: string;
  actual?: string;
  expected?: string;
  acceptanceCriteria?: string;
  severity: Severity;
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

import type { Bug, BugDetails, Screenshot } from "@/core/model/bug";
import type { ScriptEvent } from "@/core/model/events";
import type { BugDrafts } from "./use-bug-drafts";

export interface NumberedBug {
  bug: Bug;
  number: number;
}

export interface BugActions {
  busy: boolean;
  drafts: BugDrafts;
  screenshot: (screenshotId: string) => Promise<Screenshot | null>;
  save: (bug: Bug, details: BugDetails) => Promise<boolean>;
  remove: (bug: Bug) => void;
  scripts: ScriptEvent[];
  linkScript: (bug: Bug, scriptId: string, linked: boolean) => void;
  openPrompt?: (bug: Bug) => void;
}

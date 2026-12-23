import type { Bug, Screenshot } from "@/core/model/bug";
import type { EventDraft } from "@/core/model/draft";
import type {
  GapReason,
  NavigationEvent,
  ScriptEvent,
  SessionEvent,
  StepEvent,
} from "@/core/model/events";
import type { CapturedBody, NetworkEntry } from "@/core/model/network";
import type { NetworkSignal } from "@/core/model/network-signal";
import type { Environment } from "@/core/model/environment";
import type { Session, UncapturedChannel } from "@/core/model/session";
import type { ScriptOutcome } from "@/core/model/script";
import type { BuildSource, Settings } from "@/core/model/settings";
import type { RecoverableToken } from "@/core/redaction/markers";
import type { Redacted } from "@/core/redaction/redact";

export interface DeletedEvidence {
  events?: string[];
  bugs?: string[];
  screenshots?: string[];
}

export interface EvidenceBatch {
  session?: Redacted<Session>;
  events?: Redacted<SessionEvent>[];
  networkEntries?: Redacted<NetworkEntry>[];
  bugs?: Redacted<Bug>[];
  screenshots?: Redacted<Screenshot>[];
  deleted?: DeletedEvidence;
}

export interface SessionCounters {
  consoleMessages: number;
  consoleErrors: number;
  requests: number;
  failedRequests: number;
  screenshots: number;
}

export type TesterAction = StepEvent | NavigationEvent;

export interface RecentActions {
  total: number;
  latest: TesterAction[];
}

export interface SessionStore {
  save: (batch: EvidenceBatch) => Promise<void>;
  deleteSession: (sessionId: string) => Promise<void>;
  session: (sessionId: string) => Promise<Session | null>;
  sessions: () => Promise<Session[]>;
  events: (sessionId: string, afterSeq?: number) => Promise<SessionEvent[]>;
  networkEntries: (sessionId: string) => Promise<NetworkEntry[]>;
  latestNetworkEntry: (sessionId: string, requestId: string) => Promise<NetworkEntry | null>;
  bugs: (sessionId: string) => Promise<Bug[]>;
  screenshots: (sessionId: string) => Promise<Screenshot[]>;
  screenshot: (screenshotId: string) => Promise<Screenshot | null>;
  latestEvent: <Type extends SessionEvent["type"]>(
    sessionId: string,
    type: Type,
  ) => Promise<Extract<SessionEvent, { type: Type }> | null>;
  lastSeq: (sessionId: string) => Promise<number>;
  counters: (sessionId: string) => Promise<SessionCounters>;
  scripts: (sessionId: string) => Promise<ScriptEvent[]>;
  recentActions: (sessionId: string, limit: number) => Promise<RecentActions>;
}

export interface VaultWriteResult {
  unstoredIds: string[];
}

export interface SecretVault {
  add: (sessionId: string, tokens: RecoverableToken[]) => Promise<VaultWriteResult>;
  tokens: (sessionId: string) => Promise<RecoverableToken[]>;
  clear: (sessionId: string) => Promise<void>;
}

export interface Disconnection {
  tabId: number;
  reason: Extract<GapReason, "debugger-detached" | "tab-closed">;
}

export type Observation =
  | { type: "event"; draft: EventDraft }
  | { type: "dialog-closed"; accepted: boolean }
  | { type: "network"; signal: NetworkSignal }
  | { type: "uncaptured-channel"; channel: UncapturedChannel };

export interface TabObservation {
  tabId: number;
  observation: Observation;
}

export interface BodyRequest {
  requestId: string;
  mimeType: string;
}

export type PageEnvironment = Omit<Environment, "browser" | "operatingSystem" | "zoom">;

export interface PageIdentity {
  site: string;
  metaBuild: string | null;
}

export type BrowserDescription = Pick<Environment, "browser" | "operatingSystem" | "zoom">;

export interface SettingsStore {
  read: () => Promise<Settings>;
  save: (changes: Partial<Settings>) => Promise<void>;
}

export class RestrictedPageError extends Error {
  override readonly name = "RestrictedPageError";
}

export interface DebuggerPort {
  connect: (tabId: number) => Promise<void>;
  disconnect: (tabId: number) => Promise<void>;
  isConnected: (tabId: number) => Promise<boolean>;
  identifyPage: (tabId: number) => Promise<PageIdentity>;
  pageEnvironment: (tabId: number) => Promise<PageEnvironment>;
  readBuild: (tabId: number, source: BuildSource) => Promise<string | null>;
  pageUrl: (tabId: number) => Promise<string>;
  runScript: (tabId: number, code: string) => Promise<ScriptOutcome>;
  captureScreenshot: (tabId: number) => Promise<Blob>;
  requestBody: (tabId: number, request: BodyRequest) => Promise<CapturedBody>;
  responseBody: (tabId: number, request: BodyRequest) => Promise<CapturedBody>;
  onDisconnected: (listener: (disconnection: Disconnection) => void) => void;
  onObserved: (listener: (observed: TabObservation) => void) => void;
}

export interface Clock {
  now: () => number;
}

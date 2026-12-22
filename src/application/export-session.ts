import { strToU8, zipSync, type Zippable } from "fflate";
import { createHar, type HarCreator } from "@/core/har/har";
import type { SessionEvent } from "@/core/model/events";
import type { NetworkEntry } from "@/core/model/network";
import type { RecoverableToken } from "@/core/redaction/markers";
import {
  redactEvent,
  redactNetworkEntry,
  redactSession,
  type RedactionResult,
} from "@/core/redaction/redact";
import { restorableTokens, restoreNetworkEntry } from "@/core/redaction/restore";
import type { SecretVault, SessionStore, SettingsStore } from "./ports";

export type HarContent = "redacted" | "real-tokens";

export interface ExportRequest {
  sessionId: string;
  har: HarContent;
}

export interface SessionArchive {
  fileName: string;
  content: Uint8Array<ArrayBuffer>;
}

export interface TokenAvailability {
  used: number;
  missing: number;
}

export interface SessionExporter {
  tokenAvailability: (sessionId: string) => Promise<TokenAvailability>;
  exportSession: (request: ExportRequest) => Promise<SessionArchive>;
}

interface ExporterDependencies {
  store: Pick<SessionStore, "session" | "events" | "networkEntries">;
  vault: Pick<SecretVault, "tokens">;
  creator: HarCreator;
  settings: Pick<SettingsStore, "read">;
}

const NO_TOKENS: ReadonlyMap<string, string> = new Map();

const twoDigits = (value: number) => String(value).padStart(2, "0");

function folderName(startedAt: number): string {
  const date = new Date(startedAt);
  const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(twoDigits).join("-");
  return `qa-session-${day}-${twoDigits(date.getHours())}${twoDigits(date.getMinutes())}`;
}

const jsonFile = (value: unknown) => strToU8(`${JSON.stringify(value, null, 2)}\n`);

const consoleLog = (events: SessionEvent[]) =>
  events.flatMap((event) =>
    event.type === "console"
      ? [
          {
            time: new Date(event.at).toISOString(),
            level: event.level,
            text: event.text,
            ...(event.stack !== undefined && { stack: event.stack }),
          },
        ]
      : [],
  );

const tokenIdsIn = (entries: NetworkEntry[]) =>
  new Set(entries.flatMap((entry) => restoreNetworkEntry(entry, NO_TOKENS).missingTokenIds));

export function createSessionExporter({
  store,
  vault,
  creator,
  settings,
}: ExporterDependencies): SessionExporter {
  return {
    async tokenAvailability(sessionId) {
      const [entries, tokens] = await Promise.all([
        store.networkEntries(sessionId),
        vault.tokens(sessionId),
      ]);
      const used = tokenIdsIn(entries);
      const available = new Set(tokens.map(({ id }) => id));
      return { used: used.size, missing: used.difference(available).size };
    },

    async exportSession({ sessionId, har }) {
      const [session, events, entries, storedTokens, { redactionKeys }] = await Promise.all([
        store.session(sessionId),
        store.events(sessionId),
        store.networkEntries(sessionId),
        vault.tokens(sessionId),
        settings.read(),
      ]);
      if (!session) throw new Error("The session no longer exists");
      if (session.status !== "stopped") throw new Error("Stop the session before exporting it");

      const tokens: RecoverableToken[] = [...storedTokens];
      const knownTokens = new Map(tokens.map(({ id, value }) => [value, id]));
      const options = {
        createId: () => crypto.randomUUID(),
        extraKeys: redactionKeys,
        knownTokens,
      };
      const cleaned = <T>({ data, newTokens }: RedactionResult<T>): T => {
        for (const token of newTokens) knownTokens.set(token.value, token.id);
        tokens.push(...newTokens);
        return data.value;
      };
      const cleanSession = cleaned(redactSession(session, options));
      const cleanEvents = events.map((event) => cleaned(redactEvent(event, options)));
      const cleanEntries = entries.map((entry) => cleaned(redactNetworkEntry(entry, options)));

      const harFile = (exported: NetworkEntry[]) => jsonFile(createHar(exported, creator));
      const network = (): Zippable => {
        if (har === "redacted") return { "network.har": harFile(cleanEntries) };
        const values = restorableTokens(tokens, redactionKeys);
        const restored = cleanEntries.map((entry) => restoreNetworkEntry(entry, values).entry);
        return { "network.UNREDACTED.har": harFile(restored) };
      };

      const folder = folderName(session.startedAt);
      const content = zipSync({
        [folder]: {
          "session.json": jsonFile({ session: cleanSession, events: cleanEvents }),
          "console.json": jsonFile(consoleLog(cleanEvents)),
          ...network(),
        },
      });
      return { fileName: `${folder}.zip`, content };
    },
  };
}

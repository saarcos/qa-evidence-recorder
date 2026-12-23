import { strToU8, zipSync, type Zippable } from "fflate";
import type { Bug, Screenshot } from "@/core/model/bug";
import { createHar, type HarCreator } from "@/core/har/har";
import type { SessionEvent } from "@/core/model/events";
import type { NetworkEntry } from "@/core/model/network";
import type { RecoverableToken } from "@/core/redaction/markers";
import {
  redactBug,
  redactEvent,
  redactNetworkEntry,
  redactScreenshot,
  redactSession,
  type RedactionResult,
} from "@/core/redaction/redact";
import { restorableTokens, restoreNetworkEntry } from "@/core/redaction/restore";
import { bugFolder, localDate, localTime, screenshotFile } from "@/core/report/file-names";
import { bugConsole, sessionReport } from "@/core/report/report";
import { timeline } from "@/core/report/timeline";
import { bugTicket } from "@/core/ticket/ticket";
import type { SecretVault, SessionStore, SettingsStore } from "./ports";

export type HarContent = "redacted" | "real-tokens";

export interface ExportRequest {
  sessionId: string;
  har: HarContent;
  templateId: string;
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
  store: Pick<SessionStore, "session" | "events" | "networkEntries" | "bugs" | "screenshots">;
  vault: Pick<SecretVault, "tokens">;
  creator: HarCreator;
  settings: Pick<SettingsStore, "read">;
}

const NO_TOKENS: ReadonlyMap<string, string> = new Map();

const folderName = (startedAt: number) =>
  `qa-session-${localDate(startedAt)}-${localTime(startedAt).replaceAll(":", "").slice(0, 4)}`;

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

interface SavedScreenshot {
  screenshot: Screenshot;
  file: string;
}

function placeScreenshots(bugs: Bug[], screenshots: Screenshot[]): SavedScreenshot[] {
  const byBug = new Map(
    bugs.flatMap((bug, index) =>
      bug.screenshotIds.map((id) => [id, `bugs/${bugFolder(bug, index)}/screenshot.png`]),
    ),
  );
  let loose = 0;
  return screenshots.map((screenshot) => ({
    screenshot,
    file: byBug.get(screenshot.id) ?? `screenshots/${screenshotFile(screenshot, loose++)}`,
  }));
}

const imageFiles = async (saved: SavedScreenshot[]) =>
  Object.fromEntries(
    await Promise.all(
      saved.map(
        async ({ screenshot, file }): Promise<[string, Zippable[string]]> => [
          file,
          [new Uint8Array(await screenshot.image.arrayBuffer()), { level: 0 }],
        ],
      ),
    ),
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

    async exportSession({ sessionId, har, templateId }) {
      const [
        session,
        events,
        entries,
        bugs,
        screenshots,
        storedTokens,
        { redactionKeys, bugWindow, ticketTemplates },
      ] = await Promise.all([
        store.session(sessionId),
        store.events(sessionId),
        store.networkEntries(sessionId),
        store.bugs(sessionId),
        store.screenshots(sessionId),
        vault.tokens(sessionId),
        settings.read(),
      ]);
      if (!session) throw new Error("The session no longer exists");
      if (session.status !== "stopped") throw new Error("Stop the session before exporting it");

      if (bugs.some(({ status }) => status === "draft")) {
        throw new Error("Add a title to every bug, or delete it, before exporting");
      }

      const template = ticketTemplates.find(({ id }) => id === templateId);
      if (!template) throw new Error("The ticket template no longer exists");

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
      const cleanBugs = bugs.map((bug) => cleaned(redactBug(bug, options)));
      const savedScreenshots = placeScreenshots(
        cleanBugs,
        screenshots.map((screenshot) => cleaned(redactScreenshot(screenshot, options))),
      );

      const harFile = (exported: NetworkEntry[]) => jsonFile(createHar(exported, creator));
      const networkFile = har === "redacted" ? "network.har" : "network.UNREDACTED.har";
      const exportedEntries = () => {
        if (har === "redacted") return cleanEntries;
        const values = restorableTokens(tokens, redactionKeys);
        return cleanEntries.map((entry) => restoreNetworkEntry(entry, values).entry);
      };
      const consoleTexts = cleanBugs.flatMap((bug, index) => {
        const text = bugConsole(cleanSession, cleanEvents, bug, bugWindow);
        const file = `bugs/${bugFolder(bug, index)}/console.txt`;
        return text === null ? [] : [{ bugId: bug.id, file, text }];
      });
      const rows = timeline({
        session: cleanSession,
        events: cleanEvents,
        entries: cleanEntries,
        bugs: cleanBugs,
      });
      const tickets = cleanBugs.map((bug, index): [string, Uint8Array] => {
        const bugPath = `bugs/${bugFolder(bug, index)}/`;
        const ownFiles = [...savedScreenshots, ...consoleTexts]
          .filter(({ file }) => file.startsWith(bugPath))
          .map(({ file }) => file.slice(bugPath.length));
        const ticket = bugTicket({
          template: template.text,
          session: cleanSession,
          bug,
          events: cleanEvents,
          rows,
          files: [...ownFiles, "report.md", networkFile],
          bugWindow,
        });
        return [`${bugPath}ticket.md`, strToU8(ticket)];
      });
      const report = sessionReport({
        session: cleanSession,
        events: cleanEvents,
        entries: cleanEntries,
        bugs: cleanBugs,
        images: savedScreenshots.map(({ screenshot: { id, takenAt }, file }) => ({
          id,
          takenAt,
          file,
        })),
        consoleFiles: new Map(consoleTexts.map(({ bugId, file }) => [bugId, file])),
        networkFile,
        bugWindow,
      });

      const folder = folderName(session.startedAt);
      const content = zipSync({
        [folder]: {
          "report.md": strToU8(report),
          "session.json": jsonFile({
            session: cleanSession,
            events: cleanEvents,
            bugs: cleanBugs,
            screenshots: savedScreenshots.map(({ screenshot: { id, takenAt, url }, file }) => ({
              id,
              takenAt,
              url,
              file,
            })),
          }),
          "console.json": jsonFile(consoleLog(cleanEvents)),
          [networkFile]: harFile(exportedEntries()),
          ...Object.fromEntries(consoleTexts.map(({ file, text }) => [file, strToU8(text)])),
          ...Object.fromEntries(tickets),
          ...(await imageFiles(savedScreenshots)),
        },
      });
      return { fileName: `${folder}.zip`, content };
    },
  };
}

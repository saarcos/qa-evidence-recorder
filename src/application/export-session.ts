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
import { bugScripts, scriptFiles } from "@/core/report/scripts";
import { timeline } from "@/core/report/timeline";
import { bugPrompt } from "@/core/ticket/prompt";
import { bugTicket } from "@/core/ticket/ticket";
import type { SecretVault, SessionStore, SettingsStore } from "./ports";

export type HarContent = "redacted" | "real-tokens";

export interface ExportRequest {
  sessionId: string;
  har: HarContent;
  templateId: string;
}

export interface PromptRequest {
  sessionId: string;
  bugId: string;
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
  bugPrompt: (request: PromptRequest) => Promise<string>;
}

interface ExporterDependencies {
  store: Pick<SessionStore, "session" | "events" | "networkEntries" | "bugs" | "screenshots">;
  vault: Pick<SecretVault, "tokens">;
  creator: HarCreator;
  settings: Pick<SettingsStore, "read">;
}

const REDACTED_HAR = "network.har";
const UNREDACTED_HAR = "network.UNREDACTED.har";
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
  async function cleanEvidence(sessionId: string, templateId: string) {
    const [
      session,
      events,
      entries,
      bugs,
      screenshots,
      storedTokens,
      { redactionKeys, bugWindow, ticketTemplates, extraInstructions },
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
    const consoleTexts = cleanBugs.flatMap((bug, index) => {
      const text = bugConsole(cleanSession, cleanEvents, bug, bugWindow);
      const file = `bugs/${bugFolder(bug, index)}/console.txt`;
      return text === null ? [] : [{ bugId: bug.id, file, text }];
    });
    const scriptTexts = cleanBugs.flatMap((bug, index) =>
      scriptFiles(bugScripts(cleanEvents, bug)).map(({ file, text }) => ({
        bugId: bug.id,
        file: `bugs/${bugFolder(bug, index)}/${file}`,
        text,
      })),
    );

    const ticketContent = (bug: Bug, index: number, networkFile: string) => {
      const path = `bugs/${bugFolder(bug, index)}/`;
      const ownFiles = [...savedScreenshots, ...consoleTexts, ...scriptTexts]
        .filter(({ file }) => file.startsWith(path))
        .map(({ file }) => file.slice(path.length));
      const content = {
        template: template.text,
        session: cleanSession,
        bug,
        events: cleanEvents,
        files: [...ownFiles, "report.md", networkFile],
        bugWindow,
      };
      return { path, content };
    };

    return {
      session: cleanSession,
      events: cleanEvents,
      entries: cleanEntries,
      bugs: cleanBugs,
      savedScreenshots,
      consoleTexts,
      scriptTexts,
      tokens,
      redactionKeys,
      bugWindow,
      extraInstructions,
      ticketContent,
    };
  }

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

    async bugPrompt({ sessionId, bugId, templateId }) {
      const { bugs, entries, extraInstructions, ticketContent } = await cleanEvidence(
        sessionId,
        templateId,
      );
      const index = bugs.findIndex(({ id }) => id === bugId);
      const bug = bugs[index];
      if (!bug) throw new Error("The bug no longer exists");
      if (bug.status === "draft") throw new Error("Add a title to the bug first");
      return bugPrompt({
        ...ticketContent(bug, index, REDACTED_HAR).content,
        entries,
        extraInstructions,
      });
    },

    async exportSession({ sessionId, har, templateId }) {
      const {
        session,
        events,
        entries,
        bugs,
        savedScreenshots,
        consoleTexts,
        scriptTexts,
        tokens,
        redactionKeys,
        bugWindow,
        extraInstructions,
        ticketContent,
      } = await cleanEvidence(sessionId, templateId);
      if (bugs.some(({ status }) => status === "draft")) {
        throw new Error("Add a title to every bug, or delete it, before exporting");
      }

      const networkFile = har === "redacted" ? REDACTED_HAR : UNREDACTED_HAR;
      const exportedEntries = () => {
        if (har === "redacted") return entries;
        const values = restorableTokens(tokens, redactionKeys);
        return entries.map((entry) => restoreNetworkEntry(entry, values).entry);
      };
      const rows = timeline({ session, events, entries, bugs });
      const tickets = bugs.flatMap((bug, index): [string, Uint8Array][] => {
        const { path, content } = ticketContent(bug, index, networkFile);
        return [
          [`${path}ticket.md`, strToU8(bugTicket({ ...content, rows }))],
          [`${path}prompt.md`, strToU8(bugPrompt({ ...content, entries, extraInstructions }))],
        ];
      });
      const report = sessionReport({
        session,
        events,
        entries,
        bugs,
        images: savedScreenshots.map(({ screenshot: { id, takenAt }, file }) => ({
          id,
          takenAt,
          file,
        })),
        consoleFiles: new Map(consoleTexts.map(({ bugId, file }) => [bugId, file])),
        scriptFiles: new Map(
          bugs.map(({ id }) => [
            id,
            scriptTexts
              .filter(({ bugId, file }) => bugId === id && file.endsWith(".js"))
              .map(({ file }) => file),
          ]),
        ),
        networkFile,
        bugWindow,
      });

      const folder = folderName(session.startedAt);
      const content = zipSync({
        [folder]: {
          "report.md": strToU8(report),
          "session.json": jsonFile({
            session,
            events,
            bugs,
            screenshots: savedScreenshots.map(({ screenshot: { id, takenAt, url }, file }) => ({
              id,
              takenAt,
              url,
              file,
            })),
          }),
          "console.json": jsonFile(consoleLog(events)),
          [networkFile]: jsonFile(createHar(exportedEntries(), creator)),
          ...Object.fromEntries(
            [...consoleTexts, ...scriptTexts].map(({ file, text }) => [file, strToU8(text)]),
          ),
          ...Object.fromEntries(tickets),
          ...(await imageFiles(savedScreenshots)),
        },
      });
      return { fileName: `${folder}.zip`, content };
    },
  };
}

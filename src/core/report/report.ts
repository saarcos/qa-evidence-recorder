import type { Bug } from "../model/bug";
import type { Environment } from "../model/environment";
import type { SessionEvent } from "../model/events";
import type { NetworkEntry } from "../model/network";
import type { Session, UncapturedChannel } from "../model/session";
import type { BugWindow } from "../model/settings";
import { consoleGroups } from "./console-groups";
import { elapsedTime } from "./elapsed-time";
import { bugNumber, localDate, localTime } from "./file-names";
import { codeBlock, codeSpan, escapedText, singleLine } from "./markdown";
import { consoleMessages, summarize } from "./summary";
import { aroundBug, repeatText, shortened, timeline, timelineLines, windowText } from "./timeline";

export interface SavedImage {
  id: string;
  takenAt: number;
  file: string;
}

export interface ReportContent {
  session: Session;
  events: readonly SessionEvent[];
  entries: readonly NetworkEntry[];
  bugs: readonly Bug[];
  images: readonly SavedImage[];
  consoleFiles: ReadonlyMap<string, string>;
  scriptFiles: ReadonlyMap<string, readonly string[]>;
  networkFile: string;
  bugWindow: BugWindow;
}

const UNCAPTURED: Record<UncapturedChannel, string> = {
  websocket: "The page used WebSocket. Its messages were not recorded.",
  eventsource: "The page used Server-Sent Events. Their messages were not recorded.",
  "cross-origin-iframe":
    "The page embedded content from another site. What happened inside it was not recorded.",
};

const DETAILS = [
  ["summary", "Summary"],
  ["actual", "Actual result"],
  ["expected", "Expected result"],
  ["acceptanceCriteria", "Acceptance criteria"],
] as const;

const bullets = (lines: readonly string[]) => lines.map((line) => `- ${line}`).join("\n");

const amount = (count: number, name: string) => `${String(count)} ${name}${count === 1 ? "" : "s"}`;

function utcOffset(at: number): string {
  const minutes = -new Date(at).getTimezoneOffset();
  const size = Math.abs(minutes);
  const parts = [Math.floor(size / 60), size % 60].map((part) => String(part).padStart(2, "0"));
  return `UTC${minutes < 0 ? "-" : "+"}${parts.join(":")}`;
}

const moment = (at: number) => `${localDate(at)} ${localTime(at)} (${utcOffset(at)})`;

function environmentLines(environment: Environment | null): string[] {
  if (!environment) return ["Browser and system: Not detected"];
  const { browser, operatingSystem, viewport, zoom, devicePixelRatio, language, timeZone } =
    environment;
  return [
    `Browser: ${codeSpan(browser)}`,
    `System: ${codeSpan(operatingSystem)}`,
    `Viewport: ${String(viewport.width)} × ${String(viewport.height)} px`,
    `Zoom: ${String(Math.round(zoom * 100))}%`,
    `Pixel ratio: ${String(Number(devicePixelRatio.toFixed(2)))}`,
    `Language: ${codeSpan(language)}`,
    `Time zone: ${codeSpan(timeZone)}`,
  ];
}

export function bugConsole(
  { startedAt }: Pick<Session, "startedAt">,
  events: readonly SessionEvent[],
  { markedAt }: Pick<Bug, "markedAt">,
  bugWindow: BugWindow,
): string | null {
  const groups = consoleGroups(aroundBug(consoleMessages(events), markedAt, bugWindow));
  if (groups.length === 0) return null;
  return groups
    .map(({ level, text, stack, count, firstAt, lastAt }) => {
      const repeats = repeatText(count, lastAt - startedAt);
      const heading = `${elapsedTime(firstAt - startedAt)}  ${level.toUpperCase().padEnd(9)}`;
      return `${heading}${text}${repeats}\n${stack === undefined ? "" : `${stack}\n`}`;
    })
    .join("");
}

export function sessionReport({
  session,
  events,
  entries,
  bugs,
  images,
  consoleFiles,
  scriptFiles,
  networkFile,
  bugWindow,
}: ReportContent): string {
  const { startedAt, endedAt, site, build, environment, uncapturedChannels } = session;
  const summary = summarize(session, events, entries, bugs);
  const rows = timeline({ session, events, entries, bugs });
  const elapsed = (at: number) => elapsedTime(at - startedAt);
  const severities = summary.bugsBySeverity.map(
    ({ severity, count }) => `${String(count)} ${severity}`,
  );

  const warnings = [
    ...(summary.gaps > 0
      ? [
          `Part of the session may be missing (${amount(summary.gaps, "gap")}). Look for \`GAP\` in the timeline.`,
        ]
      : []),
    ...uncapturedChannels.map((channel) => UNCAPTURED[channel]),
  ];

  const bugSection = (bug: Bug, index: number): string[] => {
    const image = images.find(({ id }) => bug.screenshotIds.includes(id));
    const consoleFile = consoleFiles.get(bug.id);
    const scripts = scriptFiles.get(bug.id) ?? [];
    return [
      `### Bug ${bugNumber(index)}: ${escapedText(singleLine(bug.title))}`,
      bullets([
        `Severity: ${bug.severity}`,
        `Marked at: ${elapsed(bug.markedAt)} (${localTime(bug.markedAt)})`,
        `Page: ${codeSpan(bug.url)}`,
        ...(bug.dialogMessage === undefined
          ? []
          : [`Message shown by the page: ${codeSpan(bug.dialogMessage)}`]),
        consoleFile === undefined
          ? "Console: no messages around this bug"
          : `Console: [console.txt](${consoleFile})`,
        ...(scripts.length === 0
          ? []
          : [
              `Scripts run before it: ${scripts.map((file) => `[${file.split("/").at(-1) ?? file}](${file})`).join(", ")}`,
            ]),
        ...(image ? [] : ["Screenshot: not available"]),
      ]),
      ...DETAILS.flatMap(([field, label]) => {
        const text = bug[field];
        return text === undefined ? [] : [`**${label}**`, escapedText(text)];
      }),
      ...(image ? [`![Screenshot of bug ${bugNumber(index)}](${image.file})`] : []),
      `**What happened around it** (${windowText(bugWindow)})`,
      codeBlock(timelineLines(aroundBug(rows, bug.markedAt, bugWindow), startedAt)),
    ];
  };

  const bugImages = new Set(bugs.flatMap(({ screenshotIds }) => screenshotIds));
  const looseImages = images.filter(({ id }) => !bugImages.has(id));

  const sections = [
    `# QA session ${localDate(startedAt)} ${localTime(startedAt)}`,
    ...(warnings.length > 0 ? [`**Not everything was recorded**`, bullets(warnings)] : []),
    "## Summary",
    bullets([
      `Duration: ${summary.durationMs === null ? "Not detected" : elapsedTime(summary.durationMs)}`,
      `Bugs: ${String(bugs.length)}${severities.length > 0 ? ` (${severities.join(", ")})` : ""}`,
      `Console errors: ${String(summary.consoleErrors)}`,
      `Failed requests: ${String(summary.failedRequests)}`,
    ]),
    "## Environment",
    bullets([
      `Site: ${site === undefined ? "Not detected" : codeSpan(site)}`,
      `Version: ${build.value === null ? "Not detected" : codeSpan(build.value)}`,
      `Started: ${moment(startedAt)}`,
      ...(endedAt === undefined ? [] : [`Ended: ${moment(endedAt)}`]),
      ...environmentLines(environment),
    ]),
    "## Bugs",
    ...(bugs.length > 0 ? bugs.flatMap(bugSection) : ["No bugs were marked."]),
    ...(looseImages.length > 0
      ? [
          "## Other screenshots",
          bullets(looseImages.map(({ takenAt, file }) => `[${elapsed(takenAt)}](${file})`)),
        ]
      : []),
    ...(summary.consoleErrorGroups.length > 0
      ? [
          "## Console errors",
          codeBlock(
            summary.consoleErrorGroups.map(
              ({ text, count, firstAt, lastAt }) =>
                `${elapsed(firstAt)}  ${shortened(text)}${repeatText(count, lastAt - startedAt)}`,
            ),
          ),
        ]
      : []),
    ...(summary.failedRequests > 0
      ? [
          "## Failed requests",
          codeBlock(
            rows
              .filter(({ tag }) => tag === "NETWORK")
              .map(({ at, text }) => `${elapsed(at)}  ${text}`),
          ),
        ]
      : []),
    "## Timeline",
    "Times count from the start of the session. Successful requests are only in the HAR file.",
    codeBlock(timelineLines(rows, startedAt)),
    "## Other files",
    bullets([
      `[${networkFile}](${networkFile}): every request. Import it in the Network tab of Chrome DevTools.`,
      "[console.json](console.json): the full console log.",
      "[session.json](session.json): all the data of the session.",
    ]),
  ];
  return `${sections.join("\n\n")}\n`;
}

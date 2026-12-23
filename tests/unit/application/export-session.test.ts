import { strFromU8, unzipSync } from "fflate";
import { beforeEach, describe, expect, it } from "vitest";
import { createSessionExporter, type HarContent } from "@/application/export-session";
import { DEFAULT_TEMPLATE } from "@/core/model/ticket-template";
import type { NetworkEntryDraft } from "@/core/model/draft";
import { memorySettings, setup } from "./setup";

const PASSWORD = "hunter2-export";
const TOKEN = "export-token-91c4";
const COOKIE = "export-cookie-5d20";
const DOCUMENT = "0912345678";
const TAB = 7;

const login = (sessionId: string): NetworkEntryDraft => ({
  id: "login",
  sessionId,
  requestId: "1",
  hop: 0,
  state: "finished",
  startedAt: 1_000,
  durationMs: 20,
  resourceType: "Fetch",
  request: {
    method: "POST",
    url: `https://a.test/login?dni=${DOCUMENT}`,
    headers: [{ name: "Cookie", value: `sid=${COOKIE}` }],
    body: {
      kind: "text",
      mimeType: "application/json",
      text: `{"password":"${PASSWORD}"}`,
      truncated: false,
    },
  },
  response: {
    status: 200,
    statusText: "OK",
    headers: [],
    body: {
      kind: "text",
      mimeType: "application/json",
      text: `{"access_token":"${TOKEN}"}`,
      truncated: false,
    },
  },
});

let recorder: ReturnType<typeof setup>;
let sessionId: string;

beforeEach(async () => {
  recorder = setup();
  const started = await recorder.controller.start(TAB);
  if (!started.ok) throw new Error("The session did not start");
  sessionId = started.session.id;
  await recorder.pipeline.write(sessionId, {
    networkEntries: [login(sessionId)],
    drafts: [
      { type: "console", at: 1_000, level: "error", text: `login token=${TOKEN}`, stack: "at a" },
      { type: "navigation", at: 1_001, url: `https://a.test/?token=${TOKEN}`, spa: false },
    ],
  });
});

function exporter(extraKeys: string[] = [], extraInstructions = "") {
  return createSessionExporter({
    store: recorder.store,
    vault: recorder.vault,
    creator: { name: "Recorder", version: "1.0" },
    settings: memorySettings({ redactionKeys: extraKeys, extraInstructions }),
  });
}

async function exported(har: HarContent, extraKeys?: string[]) {
  const { fileName, content } = await exporter(extraKeys).exportSession({
    sessionId,
    har,
    templateId: DEFAULT_TEMPLATE.id,
  });
  const files = Object.fromEntries(
    Object.entries(unzipSync(content))
      .filter(([path]) => !path.endsWith("/"))
      .map(([path, bytes]) => [path.split("/").at(-1) ?? path, strFromU8(bytes)]),
  );
  return { fileName, files, paths: Object.keys(unzipSync(content)) };
}

const filesWith = (files: Record<string, string>, text: string) =>
  Object.keys(files).filter((name) => files[name]?.includes(text));

describe("exporting a stopped session", () => {
  beforeEach(async () => {
    await recorder.controller.stop();
  });

  it("puts the files in a folder named after the session", async () => {
    const { fileName, files, paths } = await exported("redacted");
    expect(fileName).toMatch(/^qa-session-\d{4}-\d{2}-\d{2}-\d{4}\.zip$/);
    expect(Object.keys(files).sort()).toEqual([
      "console.json",
      "network.har",
      "report.md",
      "session.json",
    ]);
    const folder = fileName.replace(".zip", "/");
    expect(paths.every((path) => path.startsWith(folder))).toBe(true);
    expect(JSON.parse(files["session.json"] ?? "")).toMatchObject({
      session: { id: sessionId, status: "stopped" },
      events: [{ type: "console" }, { type: "navigation" }],
    });
    expect(JSON.parse(files["console.json"] ?? "")).toEqual([
      {
        time: "1970-01-01T00:00:01.000Z",
        level: "error",
        text: expect.stringMatching(/^login token=\[REDACTED:/) as string,
        stack: "at a",
      },
    ]);
  });

  it("explains the session in the report", async () => {
    const { files } = await exported("real-tokens");
    expect(files["report.md"]).toContain("CONSOLE  login token=[REDACTED:");
    expect(files["report.md"]).toContain("[network.UNREDACTED.har](network.UNREDACTED.har)");
  });

  it("has no secret in any file by default", async () => {
    const { files } = await exported("redacted");
    for (const secret of [PASSWORD, TOKEN, COOKIE]) expect(filesWith(files, secret)).toEqual([]);
  });

  it("puts real tokens only in the unredacted HAR, and passwords nowhere", async () => {
    const { files } = await exported("real-tokens");
    expect(files).not.toHaveProperty("network.har");
    for (const token of [TOKEN, COOKIE]) {
      expect(filesWith(files, token)).toEqual(["network.UNREDACTED.har"]);
    }
    expect(filesWith(files, PASSWORD)).toEqual([]);
  });

  it.each<HarContent>(["redacted", "real-tokens"])(
    "applies keys added after recording to a %s export",
    async (har) => {
      expect(filesWith((await exported(har)).files, DOCUMENT)).toHaveLength(1);
      const { files } = await exported(har, ["dni", "access_token"]);
      expect(filesWith(files, DOCUMENT)).toEqual([]);
      expect(filesWith(files, TOKEN)).toEqual([]);
    },
  );

  it("counts the tokens used and the ones lost from memory", async () => {
    expect(await exporter().tokenAvailability(sessionId)).toEqual({ used: 2, missing: 0 });
    await recorder.vault.clear(sessionId);
    expect(await exporter().tokenAvailability(sessionId)).toEqual({ used: 2, missing: 2 });
  });
});

describe("the AI prompt of a bug", () => {
  const promptOf = (bugId: string, extraKeys: string[] = []) =>
    exporter(extraKeys).bugPrompt({ sessionId, bugId, templateId: DEFAULT_TEMPLATE.id });

  async function markBug(title?: string): Promise<string> {
    await recorder.controller.markBug();
    const bug = (await recorder.store.bugs(sessionId)).at(-1);
    if (!bug) throw new Error("The bug was not saved");
    if (title !== undefined) {
      await recorder.controller.saveBug(sessionId, bug.id, { title, severity: "high" });
    }
    return bug.id;
  }

  beforeEach(async () => {
    const failed = login(sessionId);
    const text = `{"access_token":"${TOKEN}","dni":"${DOCUMENT}"}`;
    await recorder.pipeline.write(sessionId, {
      networkEntries: [
        {
          ...failed,
          id: "failed-login",
          requestId: "2",
          response: {
            status: 500,
            statusText: "",
            headers: [],
            body: { kind: "text", mimeType: "application/json", text, truncated: false },
          },
        },
      ],
      drafts: [],
    });
  });

  it("is the same in the panel and in the zip, without secrets", async () => {
    const bugId = await markBug("Login fails");
    await recorder.controller.stop();
    const prompt = await promptOf(bugId);
    expect(prompt).toContain("POST https://a.test/login");
    expect(prompt).toContain("login token=[REDACTED:");
    for (const secret of [PASSWORD, TOKEN, COOKIE]) expect(prompt).not.toContain(secret);

    const { files } = await exported("redacted");
    expect(files["prompt.md"]).toBe(prompt);
    const complete = await exported("real-tokens");
    expect(filesWith(complete.files, TOKEN)).toEqual(["network.UNREDACTED.har"]);
  });

  it("carries the extra instructions saved in settings", async () => {
    const bugId = await markBug("Login fails");
    await recorder.controller.stop();
    const templateId = DEFAULT_TEMPLATE.id;
    const instructed = exporter([], "Create it in ADO");
    const prompt = await instructed.bugPrompt({ sessionId, bugId, templateId });
    expect(prompt).toContain("\n\nCreate it in ADO\n\n");
    const { content } = await instructed.exportSession({ sessionId, har: "redacted", templateId });
    const files = Object.entries(unzipSync(content));
    const saved = files.find(([path]) => path.endsWith("/prompt.md"))?.[1];
    expect(strFromU8(saved ?? new Uint8Array())).toBe(prompt);
  });

  it("applies keys added after recording", async () => {
    const bugId = await markBug("Login fails");
    await recorder.controller.stop();
    expect(await promptOf(bugId)).toContain(DOCUMENT);
    expect(await promptOf(bugId, ["dni"])).not.toContain(DOCUMENT);
  });

  it("needs a stopped session and a bug with a title", async () => {
    const ready = await markBug("Login fails");
    const draft = await markBug();
    await expect(promptOf(ready)).rejects.toThrow("Stop the session");
    await recorder.controller.stop();
    await expect(promptOf(ready)).resolves.toContain("Login fails");
    await expect(promptOf(draft)).rejects.toThrow("Add a title");
    await expect(promptOf("missing")).rejects.toThrow("The bug no longer exists");
  });
});

it("refuses to export a session that is still recording", async () => {
  await expect(
    exporter().exportSession({ sessionId, har: "redacted", templateId: DEFAULT_TEMPLATE.id }),
  ).rejects.toThrow("Stop the session");
});

it("refuses a ticket template that was deleted", async () => {
  await recorder.controller.stop();
  await expect(
    exporter().exportSession({ sessionId, har: "redacted", templateId: "deleted" }),
  ).rejects.toThrow("The ticket template no longer exists");
});

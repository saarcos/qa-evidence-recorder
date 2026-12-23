import { beforeEach, describe, expect, it } from "vitest";
import { createSessionExporter } from "@/application/export-session";
import { countUntitledBugs } from "@/application/untitled-bugs";
import { DEFAULT_TEMPLATE } from "@/core/model/ticket-template";
import type { EventDraft } from "@/core/model/draft";
import { strFromU8, unzipSync } from "fflate";
import { memorySettings, setup } from "./setup";

const TAB = 7;
const image = () => new Blob(["image"], { type: "image/png" });

let recorder: ReturnType<typeof setup>;
let id: string;

beforeEach(async () => {
  recorder = setup();
  const started = await recorder.controller.start(TAB);
  if (!started.ok) throw new Error("The session did not start");
  id = started.session.id;
});

const bugs = () => recorder.store.bugs(id);
const captures = async () => (await bugs()).map(({ capture }) => capture);

const observe = (draft: EventDraft) =>
  recorder.controller.capture({ tabId: TAB, observation: { type: "event", draft } });
const openAlert = () =>
  observe({
    type: "dialog",
    at: 5_000,
    kind: "alert",
    message: "This coupon is not valid",
    url: "https://a.test/cart",
  });
const closeAlert = () =>
  recorder.controller.capture({
    tabId: TAB,
    observation: { type: "dialog-closed", accepted: true },
  });

describe("marking a bug", () => {
  it("saves a draft before the screenshot is ready", async () => {
    const pending = Promise.withResolvers<Blob>();
    recorder.connection.captureScreenshot.mockReturnValueOnce(pending.promise);
    expect(await recorder.controller.markBug()).toEqual({ ok: true });
    expect(await bugs()).toMatchObject([
      { status: "draft", title: "", url: "https://a.test/cart", capture: "pending" },
    ]);
    expect(await countUntitledBugs(recorder.store)).toBe(1);

    pending.resolve(image());
    await expect.poll(captures).toEqual(["taken"]);
    const [bug] = await bugs();
    const [screenshot] = await recorder.store.screenshots(id);
    expect(bug?.screenshotIds).toEqual([screenshot?.id]);
    expect(screenshot?.takenAt).toBeGreaterThan(bug?.markedAt ?? Infinity);
  });

  it("keeps the bug when the screenshot fails", async () => {
    recorder.connection.captureScreenshot.mockRejectedValueOnce(new Error("Internal error"));
    await recorder.controller.markBug();
    await expect.poll(captures).toEqual(["failed"]);
    expect(await recorder.store.screenshots(id)).toEqual([]);
  });

  it("keeps the details written while the screenshot was being taken", async () => {
    const pending = Promise.withResolvers<Blob>();
    recorder.connection.captureScreenshot.mockReturnValueOnce(pending.promise);
    await recorder.controller.markBug();
    const [draft] = await bugs();
    const details = { title: "Payment fails", severity: "high" } as const;
    expect(await recorder.controller.saveBug(id, draft?.id ?? "", details)).toEqual({ ok: true });
    pending.resolve(image());
    await expect.poll(captures).toEqual(["taken"]);
    expect(await bugs()).toMatchObject([{ status: "ready", ...details }]);
    expect(await countUntitledBugs(recorder.store)).toBe(0);
  });

  it("works while the recording is interrupted, with the last known page", async () => {
    await observe({ type: "navigation", at: 5_000, url: "https://a.test/last", spa: false });
    await recorder.controller.handleDisconnection({ tabId: TAB, reason: "tab-closed" });
    expect(await recorder.controller.markBug()).toEqual({ ok: true });
    expect(await bugs()).toMatchObject([{ url: "https://a.test/last", capture: "failed" }]);
    expect(recorder.connection.captureScreenshot).not.toHaveBeenCalled();
  });

  it("needs an active session", async () => {
    await recorder.controller.stop();
    const refused = { ok: false, error: { type: "not-recording" } };
    expect(await recorder.controller.markBug()).toEqual(refused);
    expect(await recorder.controller.takeScreenshot()).toEqual(refused);
  });

  it("reports a bug that does not exist", async () => {
    const details = { title: "Payment fails", severity: "high" } as const;
    expect(await recorder.controller.saveBug(id, "missing", details)).toEqual({
      ok: false,
      error: { type: "bug-missing" },
    });
  });
});

describe("with a page message open", () => {
  it("saves its text and takes the screenshot when it closes", async () => {
    recorder.connection.captureScreenshot.mockRejectedValueOnce(new Error("Timed out"));
    await openAlert();
    await recorder.controller.markBug();
    expect(await bugs()).toMatchObject([
      { capture: "pending", dialogMessage: "This coupon is not valid" },
    ]);
    await closeAlert();
    await expect.poll(captures).toEqual(["taken"]);
    expect(await recorder.store.screenshots(id)).toHaveLength(1);
  });

  it("takes the pending screenshot even if the worker restarted", async () => {
    recorder.connection.captureScreenshot.mockRejectedValue(new Error("Timed out"));
    await openAlert();
    await recorder.controller.markBug();
    recorder.connection.captureScreenshot.mockResolvedValue(image());
    const { controller } = recorder.startWorker();
    await controller.recover();
    await controller.capture({
      tabId: TAB,
      observation: { type: "dialog-closed", accepted: true },
    });
    await expect.poll(captures).toEqual(["taken"]);
    expect(await recorder.store.screenshots(id)).toHaveLength(1);
  });

  it("stops without waiting for the message to close", async () => {
    recorder.connection.captureScreenshot.mockReturnValueOnce(new Promise(() => undefined));
    await openAlert();
    await recorder.controller.markBug();
    expect((await recorder.controller.stop()).ok).toBe(true);
    expect(await captures()).toEqual(["failed"]);
  });

  it("does not blame a message from before the connection was lost", async () => {
    await openAlert();
    await recorder.controller.handleDisconnection({ tabId: TAB, reason: "debugger-detached" });
    await recorder.controller.reconnect(TAB);
    await recorder.controller.markBug();
    expect((await bugs())[0]).not.toHaveProperty("dialogMessage");
  });
});

describe("stopping", () => {
  it("waits for a screenshot in progress", async () => {
    const pending = Promise.withResolvers<Blob>();
    recorder.connection.captureScreenshot.mockReturnValueOnce(pending.promise);
    await recorder.controller.markBug();
    const stopping = recorder.controller.stop();
    pending.resolve(image());
    await stopping;
    expect(await captures()).toEqual(["taken"]);
  });

  it("marks a pending screenshot as failed when the connection is lost", async () => {
    recorder.connection.captureScreenshot.mockReturnValueOnce(new Promise(() => undefined));
    await recorder.controller.markBug();
    await recorder.controller.handleDisconnection({ tabId: TAB, reason: "tab-closed" });
    expect(await captures()).toEqual(["failed"]);
  });
});

it("reports a loose screenshot that failed", async () => {
  recorder.connection.captureScreenshot.mockRejectedValueOnce(new Error("Timed out"));
  expect(await recorder.controller.takeScreenshot()).toEqual({
    ok: false,
    error: { type: "screenshot-failed" },
  });
});

it("exports bugs and loose screenshots", async () => {
  await recorder.controller.markBug();
  const [draft] = await bugs();
  await recorder.controller.saveBug(id, draft?.id ?? "", {
    title: "Login fails with password=hunter2",
    severity: "high",
  });
  expect(await recorder.controller.takeScreenshot()).toEqual({ ok: true });
  await recorder.controller.stop();
  const exporter = createSessionExporter({
    store: recorder.store,
    vault: recorder.vault,
    creator: { name: "Recorder", version: "1.0" },
    settings: memorySettings(),
  });
  const { content } = await exporter.exportSession({
    sessionId: id,
    har: "redacted",
    templateId: DEFAULT_TEMPLATE.id,
  });
  const files = unzipSync(content);
  const images = Object.keys(files).filter((path) => path.endsWith(".png"));
  expect(images).toEqual([
    expect.stringMatching(/\/bugs\/01-login-fails-with-password-redacted\/screenshot\.png$/),
    expect.stringMatching(/\/screenshots\/01-\d{6}\.png$/),
  ]);
  const ticket = files[images[0]?.replace("screenshot.png", "ticket.md") ?? ""];
  const ticketText = strFromU8(ticket ?? new Uint8Array());
  expect(ticketText).toContain("**Title:** Login fails with password=[REDACTED]\n");
  expect(ticketText).toContain("- `screenshot.png`\n- `report.md`\n- `network.har`\n");
  const session = Object.entries(files).find(([path]) => path.endsWith("session.json"));
  const text = strFromU8(session?.[1] ?? new Uint8Array());
  expect(text).not.toContain("hunter2");
  expect(JSON.parse(text)).toMatchObject({
    bugs: [{ status: "ready", severity: "high" }],
    screenshots: images.map((path) => ({ file: path.split("/").slice(1).join("/") })),
  });
});

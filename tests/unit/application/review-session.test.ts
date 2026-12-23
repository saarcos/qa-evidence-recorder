import { strFromU8, unzipSync } from "fflate";
import { beforeEach, expect, it, vi } from "vitest";
import { createSessionExporter } from "@/application/export-session";
import { DEFAULT_TEMPLATE } from "@/core/model/ticket-template";
import type { EventDraft } from "@/core/model/draft";
import { memorySettings, setup } from "./setup";

const TAB = 7;
const TITLED = { title: "Payment fails", severity: "high" } as const;

let recorder: ReturnType<typeof setup>;
let id: string;

const record = (draft: EventDraft) =>
  recorder.controller.capture({ tabId: TAB, observation: { type: "event", draft } });

const fill = (label: string, value: string): EventDraft => ({
  type: "step",
  at: 5_000,
  action: "fill",
  element: "field",
  label,
  selector: "input",
  value,
  url: "https://a.test/cart",
});

const markedBug = async () => {
  await recorder.controller.markBug();
  await expect.poll(async () => (await recorder.store.bugs(id)).at(-1)?.capture).toBe("taken");
  const bug = (await recorder.store.bugs(id)).at(-1);
  if (!bug) throw new Error("The bug was not saved");
  return bug;
};

const stepIds = async () => (await recorder.store.events(id)).map((event) => event.id);

async function exportedFiles() {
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
  return Object.entries(unzipSync(content)).map(([path, bytes]) => ({
    path,
    text: strFromU8(bytes),
  }));
}

beforeEach(async () => {
  recorder = setup();
  const started = await recorder.controller.start(TAB);
  if (!started.ok) throw new Error("The session did not start");
  id = started.session.id;
});

it("corrects a step and redacts what was written", async () => {
  await record(fill("field-3", "ana@example.test"));
  await recorder.controller.stop();
  const [stepId = ""] = await stepIds();
  const correction = { label: "Coupon", value: "SAVE20 password=hunter2" };
  expect(await recorder.controller.correctStep(id, stepId, correction)).toEqual({ ok: true });
  expect(await recorder.store.events(id)).toMatchObject([
    { id: stepId, seq: 1, label: "Coupon", value: "SAVE20 password=[REDACTED]" },
  ]);
  const exported = (await exportedFiles()).map(({ text }) => text).join("");
  expect(exported).not.toContain("ana@example.test");
  expect(exported).not.toContain("hunter2");
});

it("leaves what was deleted out of the zip", async () => {
  await record(fill("Deleted step", "one"));
  await record(fill("Kept step", "two"));
  const deletedBug = await markedBug();
  const keptBug = await markedBug();
  await recorder.controller.saveBug(id, deletedBug.id, { ...TITLED, title: "Deleted bug" });
  await recorder.controller.saveBug(id, keptBug.id, TITLED);
  await recorder.controller.takeScreenshot();
  await recorder.controller.stop();
  const loose = (await recorder.store.screenshots(id)).at(-1);
  const [stepId = ""] = await stepIds();

  expect(await recorder.controller.deleteStep(id, stepId)).toEqual({ ok: true });
  expect(await recorder.controller.deleteBug(id, deletedBug.id)).toEqual({ ok: true });
  expect(await recorder.controller.deleteScreenshot(id, loose?.id ?? "")).toEqual({ ok: true });

  const files = await exportedFiles();
  const text = files.map((file) => file.path + file.text).join("");
  expect(text).toContain("Kept step");
  expect(text).not.toContain("Deleted step");
  expect(text).not.toContain("Deleted bug");
  expect(files.map(({ path }) => path).filter((path) => path.endsWith(".png"))).toEqual([
    expect.stringMatching(/\/bugs\/01-payment-fails\/screenshot\.png$/),
  ]);
});

it("keeps a bug whose screenshot was deleted", async () => {
  const bug = await markedBug();
  await recorder.controller.saveBug(id, bug.id, TITLED);
  await recorder.controller.stop();
  await recorder.controller.deleteScreenshot(id, bug.screenshotIds[0] ?? "");
  expect(await recorder.store.bugs(id)).toMatchObject([{ ...TITLED, screenshotIds: [] }]);
  expect(await recorder.store.screenshots(id)).toEqual([]);
});

it("does not keep the screenshot of a bug deleted while it was being taken", async () => {
  const pending = Promise.withResolvers<Blob>();
  recorder.connection.captureScreenshot.mockReturnValueOnce(pending.promise);
  await recorder.controller.markBug();
  const [bug] = await recorder.store.bugs(id);
  await recorder.controller.deleteBug(id, bug?.id ?? "");
  pending.resolve(new Blob(["image"]));
  await recorder.controller.stop();
  expect(await recorder.store.bugs(id)).toEqual([]);
  expect(await recorder.store.screenshots(id)).toEqual([]);
});

it("removes the details that were emptied when a bug is edited", async () => {
  const bug = await markedBug();
  await recorder.controller.saveBug(id, bug.id, { ...TITLED, actual: "Error 500" });
  await recorder.controller.saveBug(id, bug.id, TITLED);
  const [saved] = await recorder.store.bugs(id);
  expect(saved).not.toHaveProperty("actual");
  expect(saved).toMatchObject({ ...TITLED, screenshotIds: bug.screenshotIds, status: "ready" });
});

it("refuses to export while a bug has no title", async () => {
  await markedBug();
  await recorder.controller.stop();
  await expect(exportedFiles()).rejects.toThrow("Add a title to every bug");
});

it("only changes evidence of a stopped session", async () => {
  await record(fill("Coupon", "SAVE10"));
  const refused = { ok: false, error: { type: "session-in-progress" } };
  const [stepId = ""] = await stepIds();
  expect(await recorder.controller.correctStep(id, stepId, { label: "Code" })).toEqual(refused);
  expect(await recorder.controller.deleteStep(id, stepId)).toEqual(refused);
  expect(await recorder.controller.deleteScreenshot(id, "any")).toEqual(refused);
  expect(await recorder.controller.deleteSession(id)).toEqual(refused);
  expect(await stepIds()).toEqual([stepId]);
});

it("deletes a session with its evidence and tokens", async () => {
  await record(fill("Coupon", "SAVE10"));
  await markedBug();
  await recorder.vault.add(id, [{ id: "token", value: "secret" }]);
  await recorder.controller.stop();
  expect(await recorder.controller.deleteSession(id)).toEqual({ ok: true });
  expect(await recorder.store.sessions()).toEqual([]);
  expect(await recorder.store.events(id)).toEqual([]);
  expect(await recorder.store.bugs(id)).toEqual([]);
  expect(await recorder.store.screenshots(id)).toEqual([]);
  expect(await recorder.vault.tokens(id)).toEqual([]);
});

it("reports evidence that does not exist", async () => {
  await record({ type: "console", at: 5_000, level: "log", text: "not a step" });
  await recorder.controller.stop();
  const [consoleId = ""] = await stepIds();
  const missing = (type: string) => ({ ok: false, error: { type } });
  const { controller } = recorder;
  expect(await controller.deleteStep(id, consoleId)).toEqual(missing("step-missing"));
  expect(await controller.correctStep(id, "x", { label: "y" })).toEqual(missing("step-missing"));
  expect(await controller.deleteBug(id, "x")).toEqual(missing("bug-missing"));
  expect(await controller.deleteScreenshot(id, "x")).toEqual(missing("screenshot-missing"));
  expect(await controller.deleteSession("x")).toEqual(missing("session-missing"));
});

it("does not change the evidence when the deletion fails", async () => {
  const bug = await markedBug();
  vi.spyOn(recorder.store, "save").mockRejectedValueOnce(new Error("Disk full"));
  await expect(recorder.controller.deleteBug(id, bug.id)).rejects.toThrow("Disk full");
  expect(await recorder.store.bugs(id)).toHaveLength(1);
  expect(await recorder.store.screenshots(id)).toHaveLength(1);
});

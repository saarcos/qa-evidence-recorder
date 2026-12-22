import { expect, it, vi } from "vitest";
import { consoleDraft, setup } from "./setup";

const oneTo = (count: number) => Array.from({ length: count }, (_, index) => index + 1);

it("numbers a hundred simultaneous events without holes and in few writes", async () => {
  const { pipeline, store } = setup();
  const save = vi.spyOn(store, "save");
  await Promise.all(
    oneTo(100).map((n) => pipeline.write("a", { drafts: [consoleDraft(String(n))] })),
  );
  const events = await store.events("a");
  expect(events.map(({ seq }) => seq)).toEqual(oneTo(100));
  expect(events.map((event) => event.type === "console" && event.text)).toEqual(
    oneTo(100).map(String),
  );
  expect(save).toHaveBeenCalledOnce();
});

it("continues the numbering after the worker restarts", async () => {
  const { pipeline, startWorker, store } = setup();
  await pipeline.write("a", {
    drafts: [consoleDraft("one"), consoleDraft("two")],
  });
  await startWorker().pipeline.write("a", { drafts: [consoleDraft("three")] });
  expect((await store.events("a")).map(({ seq }) => seq)).toEqual([1, 2, 3]);
});

it("keeps the same id for a token after the worker restarts", async () => {
  const { pipeline, startWorker, store, vault } = setup();
  const draft = consoleDraft("Authorization: Bearer abcdefghijklmnop1234567890");
  await pipeline.write("a", { drafts: [draft] });
  await startWorker().pipeline.write("a", { drafts: [draft] });
  const [first, second] = await store.events("a");
  expect(first).toMatchObject({
    text: expect.stringContaining("[REDACTED:") as string,
  });
  expect(second).toMatchObject({
    text: first?.type === "console" && first.text,
  });
  expect(await vault.tokens("a")).toHaveLength(1);
});

it("tells the caller about a failed write and leaves a gap in its place", async () => {
  const { pipeline, store } = setup();
  await pipeline.write("a", { drafts: [consoleDraft("before")] });
  vi.spyOn(store, "save").mockRejectedValueOnce(new Error("disk full"));
  await expect(pipeline.write("a", { drafts: [consoleDraft("lost")] })).rejects.toThrow(
    "disk full",
  );
  await pipeline.write("a", { drafts: [consoleDraft("after")] });
  await pipeline.write("a", { drafts: [consoleDraft("later")] });
  expect(await store.events("a")).toMatchObject([
    { seq: 1, text: "before" },
    { seq: 2, type: "gap", reason: "write-failed" },
    { seq: 3, text: "after" },
    { seq: 4, text: "later" },
  ]);
});

it("does not mix sessions written at the same time", async () => {
  const { pipeline, store } = setup();
  await Promise.all(
    ["a", "b", "a"].map((id) => pipeline.write(id, { drafts: [consoleDraft(id)] })),
  );
  expect((await store.events("a")).map(({ seq }) => seq)).toEqual([1, 2]);
  expect((await store.events("b")).map(({ seq }) => seq)).toEqual([1]);
});

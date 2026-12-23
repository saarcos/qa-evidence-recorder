import { expect, it, vi } from "vitest";
import { createCdpClient, type DebuggerApi } from "@/platform/cdp/client";

const listener = { addListener: () => undefined };

function clientWith(answers: Record<string, () => Promise<object>>) {
  const sendCommand = vi.fn((_target: unknown, method: string) => {
    const answer = answers[method];
    return answer ? answer() : Promise.reject(new Error(`Unexpected ${method}`));
  });
  const api = { sendCommand, onEvent: listener, onDetach: listener } as unknown as DebuggerApi;
  return createCdpClient({
    api,
    clock: { now: () => 0 },
    loadRecorder: () => Promise.resolve(""),
    scriptTimeoutMs: 5,
  });
}

const evaluating = (answer: () => Promise<object>) =>
  clientWith({ "Runtime.evaluate": answer }).runScript(1, "x");

it("stops waiting for a script that never answers", async () => {
  const outcome = await evaluating(() => new Promise(() => undefined));
  expect(outcome).toEqual({ error: expect.stringContaining("may still be running") as unknown });
});

it("records that the page went away, but not a script that never ran", async () => {
  const closed = "Inspected target navigated or closed";
  expect(await evaluating(() => Promise.reject(new Error(closed)))).toEqual({
    error: "The page changed or closed before the script finished.",
  });
  await expect(
    evaluating(() => Promise.reject(new Error("Debugger is not attached to the tab with id: 1."))),
  ).rejects.toThrow("not attached");
});

it("describes an object that cannot be serialized", async () => {
  const client = clientWith({
    "Runtime.evaluate": () =>
      Promise.resolve({ result: { type: "object", objectId: "1", description: "Window" } }),
    "Runtime.callFunctionOn": () =>
      Promise.resolve({ result: { type: "object" }, exceptionDetails: { text: "Uncaught" } }),
  });
  expect(await client.runScript(1, "window")).toEqual({ result: "Window" });
});

it("says how long a result is when it is too long to save", async () => {
  const client = clientWith({
    "Runtime.evaluate": () => Promise.resolve({ result: { type: "object", objectId: "1" } }),
    "Runtime.callFunctionOn": () =>
      Promise.resolve({ result: { type: "number", value: 2_000_000 } }),
  });
  expect(await client.runScript(1, "big")).toEqual({
    result: "The result has 2000000 characters, too many to save.",
  });
});

import { describe, expect, it, vi } from "vitest";
import { createSessionDescriber, type TestedVersion } from "@/application/describe-session";
import type { DebuggerPort } from "@/application/ports";
import type { BuildRule } from "@/core/model/settings";
import { consoleDraft, memorySettings, setup } from "./setup";

const TAB = 7;
const RULE: BuildRule = { site: "a.test", kind: "variable", path: "APP.version" };

const browser = { browser: "Google Chrome 159", operatingSystem: "Windows 11", zoom: 1 };
const page = {
  viewport: { width: 1280, height: 663 },
  devicePixelRatio: 1,
  language: "es-EC",
  timeZone: "America/Guayaquil",
};
const environment = { ...browser, ...page };
const version: TestedVersion = { site: "a.test", build: { value: "1.0", source: "meta" } };

function describerWith(rules: BuildRule[] = []) {
  const connection = {
    identifyPage: vi.fn<DebuggerPort["identifyPage"]>(() =>
      Promise.resolve({ site: "a.test", metaBuild: "1.0" }),
    ),
    pageEnvironment: vi.fn<DebuggerPort["pageEnvironment"]>(() => Promise.resolve(page)),
    readBuild: vi.fn<DebuggerPort["readBuild"]>(() => Promise.resolve("2.0")),
  };
  const describer = createSessionDescriber({
    connection,
    settings: memorySettings({ buildRules: rules }),
    describeBrowser: () => Promise.resolve(browser),
  });
  return { ...connection, describer };
}

describe("reading the page", () => {
  it("joins what the browser and the page know", async () => {
    const { describer } = describerWith();
    expect(await describer.environment(TAB)).toEqual(environment);
    expect(await describer.version(TAB)).toEqual(version);
  });

  it("uses only the rule of that site", async () => {
    const other = describerWith([{ ...RULE, site: "b.test" }]);
    expect(await other.describer.version(TAB)).toEqual(version);
    expect(other.readBuild).not.toHaveBeenCalled();
    const own = describerWith([RULE]);
    expect((await own.describer.version(TAB))?.build).toEqual({ value: "2.0", source: "rule" });
  });

  it("falls back to the page when the rule fails", async () => {
    const { describer, readBuild } = describerWith([RULE]);
    readBuild.mockRejectedValueOnce(new Error("Timed out"));
    expect(await describer.version(TAB)).toEqual(version);
  });

  it("gives up without failing when the page does not answer", async () => {
    const { describer, identifyPage, pageEnvironment } = describerWith();
    identifyPage.mockRejectedValueOnce(new Error("Timed out"));
    pageEnvironment.mockRejectedValueOnce(new Error("Timed out"));
    expect(await describer.version(TAB)).toBeNull();
    expect(await describer.environment(TAB)).toBeNull();
  });
});

describe("the session", () => {
  async function started(context = setup()) {
    const result = await context.controller.start(TAB);
    if (!result.ok) throw new Error("The session did not start");
    const { id } = result.session;
    return { ...context, id, saved: () => context.store.session(id) };
  }

  function delayed<T>() {
    let answer: (value: T) => void = () => undefined;
    const reading = new Promise<T>((resolve) => {
      answer = resolve;
    });
    return {
      reading,
      answer: (value: T) => {
        answer(value);
      },
    };
  }

  it("records while the page is still being read", async () => {
    const context = setup();
    const { reading, answer } = delayed<typeof environment>();
    context.describer.version.mockResolvedValue(version);
    context.describer.environment.mockReturnValue(reading);
    const { controller, id, saved, store } = await started(context);
    await controller.capture({
      tabId: TAB,
      observation: { type: "event", draft: consoleDraft("early", 9_000) },
    });
    expect(await store.events(id)).toHaveLength(1);
    await vi.waitFor(async () => {
      expect(await saved()).toMatchObject({ ...version, environment: null });
    });
    answer(environment);
    await vi.waitFor(async () => {
      expect(await saved()).toMatchObject({ status: "recording", ...version, environment });
    });
  });

  it("keeps a version entered while the page was being read", async () => {
    const context = setup();
    const { reading, answer } = delayed<TestedVersion>();
    context.describer.version.mockReturnValue(reading);
    const { controller, id, saved } = await started(context);
    await controller.setBuild(id, "3.0");
    answer(version);
    await vi.waitFor(async () => {
      expect(await saved()).toMatchObject({
        site: "a.test",
        build: { value: "3.0", source: "manual" },
      });
    });
  });

  it("tries again after a reconnection only if it has no environment", async () => {
    const { controller, describer, saved } = await started();
    const lose = () => controller.handleDisconnection({ tabId: TAB, reason: "debugger-detached" });
    describer.environment.mockResolvedValue(environment);
    await lose();
    await controller.reconnect(TAB);
    await vi.waitFor(async () => {
      expect(await saved()).toMatchObject({ environment });
    });
    await lose();
    await controller.reconnect(TAB);
    expect(describer.environment).toHaveBeenCalledTimes(2);
  });

  it("accepts a version after stopping", async () => {
    const { controller, id, saved } = await started();
    await controller.stop();
    await controller.setBuild(id, "3.0");
    expect(await saved()).toMatchObject({
      status: "stopped",
      build: { value: "3.0", source: "manual" },
    });
    expect(await controller.setBuild("missing", "3.0")).toEqual({
      ok: false,
      error: { type: "session-missing" },
    });
  });
});

it("applies a new redaction key to what is recorded next", async () => {
  const { pipeline, settings, store } = setup();
  const log = (text: string) => pipeline.write("s", { drafts: [consoleDraft(text)] });
  await log("cedula=0912345678");
  await settings.save({ redactionKeys: ["cedula"] });
  await log("cedula=0912345678");
  expect(await store.events("s")).toMatchObject([
    { text: "cedula=0912345678" },
    { text: "cedula=[REDACTED]" },
  ]);
});

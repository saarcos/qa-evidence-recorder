import { describe, expect, it } from "vitest";
import { DEFAULT_BUG_WINDOW, parseSettings } from "@/core/model/settings";
import { DEFAULT_TEMPLATE } from "@/core/model/ticket-template";
import { detectedBuild, endpointBuild, manualBuild } from "@/core/normalize/build";
import { browserLabel, operatingSystemLabel } from "@/core/normalize/environment";
import { createOwnTrafficFilter, OWN_SCRIPT_URL } from "@/platform/cdp/own-traffic";
import { ruleFrom } from "@/ui/settings/build-rule";

describe("the version of the site", () => {
  it("prefers the rule, then the page, and never guesses", () => {
    expect(detectedBuild("2.0", "1.0")).toEqual({ value: "2.0", source: "rule" });
    expect(detectedBuild(null, "1.0")).toEqual({ value: "1.0", source: "meta" });
    expect(detectedBuild(null, null)).toEqual({ value: null, source: "none" });
  });

  it("returns to not detected when the manual value is cleared", () => {
    expect(manualBuild(" 1.4.2 ")).toEqual({ value: "1.4.2", source: "manual" });
    expect(manualBuild("  ")).toEqual({ value: null, source: "none" });
  });

  it.each([
    ['{"commit":"abc","version":"1.4.2"}', undefined, "1.4.2"],
    ['{"build":{"version":"7"},"release":42}', undefined, "42"],
    ['{"build":{"version":"7"},"version":"1"}', "build.version", "7"],
    ['{"version":"1"}', "build.version", null],
    ["1.4.2\n", undefined, "1.4.2"],
    ['"1.4.2"', undefined, "1.4.2"],
    ["<!doctype html><title>Shop</title>", undefined, null],
    ['{"version":', undefined, null],
    ["null", undefined, null],
    ['{"name":"shop"}', undefined, null],
  ])("reads %s with the field %s as %s", (text, field, expected) => {
    expect(endpointBuild(text, field)).toBe(expected);
  });
});

describe("the environment", () => {
  it("names the real browser instead of its engine", () => {
    const engine = { brand: "Chromium", version: "159.0.1" };
    const placeholder = { brand: "Not/A)Brand", version: "8.0" };
    const chrome = { brand: "Google Chrome", version: "159.0.1" };
    expect(browserLabel([placeholder, engine, chrome])).toBe("Google Chrome 159.0.1");
    expect(browserLabel([placeholder, engine])).toBe("Chromium 159.0.1");
  });

  it.each([
    ["Windows", "15.0.0", "Windows 11"],
    ["Windows", "10.0.0", "Windows 10"],
    ["Windows", "0.3.0", "Windows"],
    ["macOS", "15.1.0", "macOS 15.1.0"],
    ["Linux", "", "Linux"],
  ])("names %s %s as %s", (platform, version, expected) => {
    expect(operatingSystemLabel(platform, version)).toBe(expected);
  });
});

describe("stored settings", () => {
  it("start empty", () => {
    expect(parseSettings({})).toEqual({
      bugWindow: DEFAULT_BUG_WINDOW,
      buildRules: [],
      manualBuilds: {},
      redactionKeys: [],
      ticketTemplates: [DEFAULT_TEMPLATE],
      lastTemplateId: null,
      extraInstructions: "",
      savedScripts: [],
    });
  });

  it("drop what does not have the expected shape", () => {
    const valid = { site: "a.test", kind: "variable", path: "APP.version" };
    const template = { id: "a", name: "Short", text: "{{title}}" };
    const saved = { id: "s", name: "expire", code: "expireCard()" };
    const parsed = parseSettings({
      buildRules: [
        valid,
        { ...valid, path: "alert(1)" },
        { site: "a.test", kind: "endpoint", path: "//b.test/version" },
        null,
      ],
      manualBuilds: { "a.test": "1", "b.test": 2 },
      redactionKeys: ["cedula", 7],
      bugWindow: { beforeSeconds: 60, afterSeconds: -1 },
      ticketTemplates: [template, { ...template, text: " " }, { ...template, name: 7 }, null],
      lastTemplateId: 7,
      extraInstructions: ["Create it in ADO"],
      savedScripts: [saved, { ...saved, code: "" }, { ...saved, name: 7 }, null],
    });
    expect(parsed).toEqual({
      buildRules: [valid],
      manualBuilds: { "a.test": "1" },
      redactionKeys: ["cedula"],
      bugWindow: { beforeSeconds: 60, afterSeconds: 5 },
      ticketTemplates: [template],
      lastTemplateId: null,
      extraInstructions: "",
      savedScripts: [saved],
    });
  });
});

describe("a rule written by the tester", () => {
  const draft = { site: "https://a.test:8080/cart", field: "" };

  it("keeps only the host of a pasted address", () => {
    expect(ruleFrom({ ...draft, kind: "variable", target: "APP.version" })).toEqual({
      ok: true,
      rule: { site: "a.test:8080", kind: "variable", path: "APP.version" },
    });
  });

  it.each([
    ["variable", "alert(1)"],
    ["variable", "APP['version']"],
    ["endpoint", "https://b.test/version.json"],
    ["endpoint", "//b.test/version.json"],
    ["endpoint", "/\\b.test/version.json"],
  ] as const)("rejects a %s such as %s", (kind, target) => {
    expect(ruleFrom({ ...draft, kind, target }).ok).toBe(false);
  });
});

describe("requests of the extension", () => {
  const request = (requestId: string, url: string) => ({
    requestId,
    initiator: { type: "script", stack: { callFrames: [{ url }] } },
  });

  it("are recognized until they end, including their console errors", () => {
    const isOwn = createOwnTrafficFilter();
    const failure = (networkRequestId: string) => ({ entry: { networkRequestId } });
    expect(isOwn("Network.requestWillBeSent", request("1", OWN_SCRIPT_URL))).toBe(true);
    expect(isOwn("Network.requestWillBeSent", request("2", "https://a.test/app.js"))).toBe(false);
    expect(isOwn("Network.loadingFinished", { requestId: "1" })).toBe(true);
    expect(isOwn("Network.loadingFinished", { requestId: "2" })).toBe(false);
    expect(isOwn("Log.entryAdded", failure("1"))).toBe(true);
    expect(isOwn("Log.entryAdded", failure("2"))).toBe(false);
    expect(isOwn("Log.entryAdded", { entry: { url: OWN_SCRIPT_URL } })).toBe(true);
    expect(isOwn("Page.loadEventFired", {})).toBe(false);
  });
});

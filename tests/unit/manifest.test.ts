import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { build } from "wxt";

const ALLOWED_PERMISSIONS = ["debugger", "sidePanel", "storage", "unlimitedStorage"];

let outDir: string;
let manifest: Record<string, unknown>;

beforeAll(async () => {
  outDir = await mkdtemp(join(tmpdir(), "qa-evidence-recorder-"));
  await build({ mode: "production", outDir, logger: silentLogger() });
  manifest = JSON.parse(
    await readFile(join(outDir, "chrome-mv3", "manifest.json"), "utf8"),
  ) as Record<string, unknown>;
}, 60_000);

afterAll(async () => {
  await rm(outDir, { recursive: true, force: true });
});

function silentLogger() {
  const ignore = () => undefined;
  return {
    debug: ignore,
    log: ignore,
    info: ignore,
    warn: ignore,
    error: ignore,
    fatal: ignore,
    success: ignore,
    level: 0,
  };
}

describe("production manifest", () => {
  it("requests only the permissions listed in the plan", () => {
    expect([...(manifest["permissions"] as string[])].sort()).toEqual(ALLOWED_PERMISSIONS);
  });

  it("requests no access to sites", () => {
    expect(manifest).not.toHaveProperty("host_permissions");
    expect(manifest).not.toHaveProperty("optional_host_permissions");
    expect(manifest).not.toHaveProperty("optional_permissions");
    expect(manifest).not.toHaveProperty("content_scripts");
  });

  it("suggests a shortcut to mark bugs", () => {
    expect(manifest["commands"]).toMatchObject({
      "mark-bug": { suggested_key: { default: "Alt+Shift+M" } },
    });
  });

  it("has an icon for each size Chrome uses", () => {
    expect(manifest["icons"]).toEqual({
      16: "icon/16.png",
      32: "icon/32.png",
      48: "icon/48.png",
      128: "icon/128.png",
    });
  });

  it("opens the side panel page", () => {
    expect(manifest["manifest_version"]).toBe(3);
    expect(manifest["side_panel"]).toEqual({ default_path: "sidepanel.html" });
    expect(manifest).toHaveProperty("action");
  });
});

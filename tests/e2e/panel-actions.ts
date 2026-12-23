import { readFile } from "node:fs/promises";
import { expect, type Page } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";

export const button = (panel: Page, name: string) =>
  panel.getByRole("button", { name, exact: true });

export async function startFromPanel(panel: Page) {
  await button(panel, "Start").click();
  await expect(panel.getByRole("status")).toHaveText("Recording");
}

export async function stopFromPanel(panel: Page) {
  await panel.bringToFront();
  await button(panel, "Stop").click();
  await expect(panel.getByRole("status")).toHaveText("Session saved");
}

export async function exportFiles(panel: Page): Promise<Map<string, string>> {
  await button(panel, "Export").click();
  const downloading = panel.waitForEvent("download");
  await button(panel, "Export .zip").click();
  const files = unzipSync(await readFile(await (await downloading).path()));
  return new Map(
    Object.entries(files)
      .filter(([path]) => !path.endsWith("/"))
      .map(([path, bytes]) => [path.slice(path.indexOf("/") + 1), strFromU8(bytes)]),
  );
}

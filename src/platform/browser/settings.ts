import type { Browser } from "wxt/browser";
import type { SettingsStore } from "@/application/ports";
import { parseSettings } from "@/core/model/settings";

export type SettingsArea = Pick<Browser.storage.StorageArea, "get" | "set">;

export function createSettingsStore(area: SettingsArea): SettingsStore {
  return {
    read: async () =>
      parseSettings(
        await area.get([
          "bugWindow",
          "buildRules",
          "manualBuilds",
          "redactionKeys",
          "ticketTemplates",
          "lastTemplateId",
          "extraInstructions",
          "savedScripts",
        ]),
      ),
    save: (changes) => area.set({ ...changes }),
  };
}

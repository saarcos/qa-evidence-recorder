import type { Environment } from "@/core/model/environment";
import type { Build } from "@/core/model/session";
import { detectedBuild } from "@/core/normalize/build";
import type { BrowserDescription, DebuggerPort, SettingsStore } from "./ports";

export interface TestedVersion {
  site: string;
  build: Build;
}

export interface SessionDescriber {
  version: (tabId: number) => Promise<TestedVersion | null>;
  environment: (tabId: number) => Promise<Environment | null>;
}

interface DescriberDependencies {
  connection: Pick<DebuggerPort, "identifyPage" | "pageEnvironment" | "readBuild">;
  settings: Pick<SettingsStore, "read">;
  describeBrowser: (tabId: number) => Promise<BrowserDescription>;
}

async function orNull<T>(reading: Promise<T>): Promise<T | null> {
  try {
    return await reading;
  } catch {
    return null;
  }
}

export function createSessionDescriber({
  connection,
  settings,
  describeBrowser,
}: DescriberDependencies): SessionDescriber {
  async function buildFromRule(tabId: number, site: string): Promise<string | null> {
    const rule = (await settings.read()).buildRules.find((candidate) => candidate.site === site);
    return rule ? connection.readBuild(tabId, rule) : null;
  }

  return {
    async version(tabId) {
      const page = await orNull(connection.identifyPage(tabId));
      if (!page) return null;
      const fromRule = await orNull(buildFromRule(tabId, page.site));
      return { site: page.site, build: detectedBuild(fromRule, page.metaBuild) };
    },

    async environment(tabId) {
      const [browser, page] = await Promise.all([
        orNull(describeBrowser(tabId)),
        orNull(connection.pageEnvironment(tabId)),
      ]);
      return browser && page && { ...browser, ...page };
    },
  };
}

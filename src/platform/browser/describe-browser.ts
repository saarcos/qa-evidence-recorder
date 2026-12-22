import { browser } from "wxt/browser";
import type { BrowserDescription } from "@/application/ports";
import {
  browserLabel,
  operatingSystemLabel,
  type BrandVersion,
} from "@/core/normalize/environment";

interface UserAgentData {
  platform: string;
  getHighEntropyValues: (
    hints: ("fullVersionList" | "platformVersion")[],
  ) => Promise<{ fullVersionList: BrandVersion[]; platformVersion: string }>;
}

export async function describeBrowser(tabId: number): Promise<BrowserDescription> {
  const { userAgentData } = navigator as unknown as { userAgentData: UserAgentData };
  const [{ fullVersionList, platformVersion }, zoom] = await Promise.all([
    userAgentData.getHighEntropyValues(["fullVersionList", "platformVersion"]),
    browser.tabs.getZoom(tabId),
  ]);
  return {
    browser: browserLabel(fullVersionList),
    operatingSystem: operatingSystemLabel(userAgentData.platform, platformVersion),
    zoom,
  };
}

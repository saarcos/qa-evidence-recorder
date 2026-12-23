import { browser } from "wxt/browser";

const COLOR = "#b3261e";

async function showBadge(text: string): Promise<void> {
  await browser.action.setBadgeBackgroundColor({ color: COLOR });
  await browser.action.setBadgeText({ text });
}

export const showCount = (count: number) => showBadge(count === 0 ? "" : String(count));

export const showAlert = () => showBadge("!");

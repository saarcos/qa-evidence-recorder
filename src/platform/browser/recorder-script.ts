import { browser } from "wxt/browser";

export async function loadRecorderScript(): Promise<string> {
  const response = await fetch(browser.runtime.getURL("/recorder.js"));
  return response.text();
}

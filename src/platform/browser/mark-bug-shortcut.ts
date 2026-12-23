import { browser } from "wxt/browser";

const COMMAND = "mark-bug";

export function onMarkBugShortcut(listener: () => Promise<void>): void {
  browser.commands.onCommand.addListener((command) => {
    if (command === COMMAND) void listener();
  });
}

export async function markBugShortcut(): Promise<string | null> {
  const commands = await browser.commands.getAll();
  return commands.find(({ name }) => name === COMMAND)?.shortcut || null;
}

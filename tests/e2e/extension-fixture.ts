import { fileURLToPath } from "node:url";
import { test as base, chromium, type BrowserContext, type Worker } from "@playwright/test";
import { startShopFixture, type ShopFixture } from "../fixtures/server.ts";

export const EXTENSION_PATH = fileURLToPath(new URL("../../.output/chrome-mv3", import.meta.url));

interface ExtensionFixtures {
  extensionPath: string;
  context: BrowserContext;
  serviceWorker: Worker;
  extensionId: string;
}

interface SharedFixtures {
  shop: ShopFixture;
}

export const launchWithExtension = (extensionPath: string, profile = "") =>
  chromium.launchPersistentContext(profile, {
    channel: "chromium",
    viewport: null,
    args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
  });

export const test = base.extend<ExtensionFixtures, SharedFixtures>({
  shop: [
    async ({}, use) => {
      const shop = await startShopFixture();
      await use(shop);
      await shop.close();
    },
    { scope: "worker" },
  ],
  extensionPath: async ({}, use) => {
    await use(EXTENSION_PATH);
  },
  context: async ({ extensionPath }, use) => {
    const context = await launchWithExtension(extensionPath);
    await use(context);
    await context.close();
  },
  serviceWorker: async ({ context }, use) => {
    await use(context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker")));
  },
  extensionId: async ({ serviceWorker }, use) => {
    await use(new URL(serviceWorker.url()).host);
  },
});

export { expect } from "@playwright/test";

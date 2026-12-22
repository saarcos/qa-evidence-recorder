import { fileURLToPath } from "node:url";
import { test as base, chromium, type BrowserContext, type Worker } from "@playwright/test";
import { startShopFixture, type ShopFixture } from "../fixtures/server.ts";

const EXTENSION_PATH = fileURLToPath(new URL("../../.output/chrome-mv3", import.meta.url));

interface ExtensionFixtures {
  context: BrowserContext;
  serviceWorker: Worker;
  extensionId: string;
}

interface SharedFixtures {
  shop: ShopFixture;
}

export const test = base.extend<ExtensionFixtures, SharedFixtures>({
  shop: [
    async ({}, use) => {
      const shop = await startShopFixture();
      await use(shop);
      await shop.close();
    },
    { scope: "worker" },
  ],
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium",
      args: [
        `--disable-extensions-except=${EXTENSION_PATH}`,
        `--load-extension=${EXTENSION_PATH}`,
      ],
    });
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

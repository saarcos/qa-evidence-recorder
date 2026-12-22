import { startShopFixture } from "./server.ts";

const { shopUrl } = await startShopFixture({ shop: 4173, partner: 4174 });
console.log(`Demo shop running at ${shopUrl}`);

import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export interface ShopFixture {
  shopUrl: string;
  partnerUrl: string;
  close: () => Promise<void>;
}

export interface ShopFixturePorts {
  shop: number;
  partner: number;
}

type Handler = (request: IncomingMessage, response: ServerResponse) => void | Promise<void>;

const APP_DIRECTORY = new URL("./app/", import.meta.url);
const SHOP_VERSION = "1.4.2-demo";
const FAKE_ACCESS_TOKEN = "demo-access-token-7f3a91";
const FAKE_SESSION_COOKIE = "demo-session-cookie-c25e08";

const PRODUCTS = [
  { id: "lamp", name: "Desk lamp", price: 39 },
  { id: "mug", name: "Ceramic mug", price: 12 },
  { id: "notebook", name: "Dotted notebook", price: 9 },
];

function sendJson(
  response: ServerResponse,
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
) {
  response.writeHead(status, { "content-type": "application/json", ...headers });
  response.end(JSON.stringify(body));
}

function serveFile(name: string, contentType: string): Handler {
  return async (_request, response) => {
    const content = await readFile(new URL(name, APP_DIRECTORY));
    response.writeHead(200, { "content-type": contentType, "cache-control": "no-store" });
    response.end(content);
  };
}

const shopPage = serveFile("shop.html", "text/html; charset=utf-8");

function shopRoutes(partnerUrl: string): Record<string, Handler> {
  return {
    "GET /": shopPage,
    "GET /login": shopPage,
    "GET /checkout": shopPage,
    "GET /orders/8841": shopPage,
    "GET /shop.js": serveFile("shop.js", "text/javascript; charset=utf-8"),
    "GET /shop.css": serveFile("shop.css", "text/css; charset=utf-8"),
    "GET /version.json": (_request, response) => {
      sendJson(response, 200, { version: SHOP_VERSION });
    },
    "GET /api/products": (_request, response) => {
      sendJson(response, 200, PRODUCTS);
    },
    "POST /api/login": (_request, response) => {
      sendJson(
        response,
        200,
        { user: "Demo Tester", access_token: FAKE_ACCESS_TOKEN },
        { "set-cookie": `sid=${FAKE_SESSION_COOKIE}; Path=/; HttpOnly` },
      );
    },
    "POST /api/orders": (_request, response) => {
      sendJson(response, 500, { error: "Payment provider rejected the saved card" });
    },
    "GET /orders/latest": (_request, response) => {
      response.writeHead(302, { location: "/orders/8841" });
      response.end();
    },
    "GET /api/order-updates": (_request, response) => {
      response.writeHead(200, { "content-type": "text/event-stream" });
      response.write("data: shipped\n\n");
    },
    "POST /api/pay-later": (_request, response) => {
      sendJson(response, 200, { approvalUrl: `${partnerUrl}/approve` });
    },
  };
}

const partnerRoutes: Record<string, Handler> = {
  "GET /approve": serveFile("partner.html", "text/html; charset=utf-8"),
  "GET /shop.css": serveFile("shop.css", "text/css; charset=utf-8"),
};

function createRoutedServer(routes: Record<string, Handler>): Server {
  return createServer((request, response) => {
    const { pathname } = new URL(request.url ?? "/", "http://fixture");
    const handler =
      routes[`${request.method ?? "GET"} ${pathname}`] ??
      (/^GET \/products\/[a-z]+$/.test(`${request.method ?? "GET"} ${pathname}`)
        ? shopPage
        : undefined);
    if (!handler) {
      sendJson(response, 404, { error: "Not found" });
      return;
    }
    Promise.resolve(handler(request, response)).catch((error: unknown) => {
      response.destroy(error instanceof Error ? error : new Error(String(error)));
    });
  });
}

function listen(server: Server, port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      resolve((server.address() as AddressInfo).port);
    });
  });
}

function close(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) reject(error);
      else resolve();
    });
    server.closeAllConnections();
  });
}

export async function startShopFixture(
  ports: ShopFixturePorts = { shop: 0, partner: 0 },
): Promise<ShopFixture> {
  const partner = createRoutedServer(partnerRoutes);
  const partnerUrl = `http://127.0.0.1:${String(await listen(partner, ports.partner))}`;
  const shop = createRoutedServer(shopRoutes(partnerUrl));
  const shopUrl = `http://localhost:${String(await listen(shop, ports.shop))}`;
  return {
    shopUrl,
    partnerUrl,
    close: async () => {
      await Promise.all([close(shop), close(partner)]);
    },
  };
}

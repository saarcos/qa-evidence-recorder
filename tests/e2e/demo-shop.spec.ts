import type { Page } from "@playwright/test";
import { expect, test } from "./extension-fixture.ts";

async function openCheckout(page: Page, shopUrl: string) {
  await page.goto(shopUrl);
  await page.getByRole("link", { name: "Desk lamp" }).click();
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByRole("heading", { name: "Checkout" })).toBeVisible();
}

test("navigates without reloading the document", async ({ page, shop }) => {
  const documents: string[] = [];
  page.on("request", (request) => {
    if (request.isNavigationRequest()) documents.push(request.url());
  });
  await openCheckout(page, shop.shopUrl);
  expect(page.url()).toBe(`${shop.shopUrl}/checkout`);
  expect(documents).toEqual([`${shop.shopUrl}/`]);
});

test("fails the payment with a 500 and an uncaught error", async ({ page, shop }) => {
  await openCheckout(page, shop.shopUrl);
  const response = page.waitForResponse("**/api/orders");
  const pageError = page.waitForEvent("pageerror");
  await page.getByRole("button", { name: "Pay now" }).click();
  expect((await response).status()).toBe(500);
  expect((await pageError).message).toContain("reading 'id'");
});

test("logs a console error and shows an alert for an invalid coupon", async ({ page, shop }) => {
  await openCheckout(page, shop.shopUrl);
  const consoleError = page.waitForEvent("console", (message) => message.type() === "error");
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Apply coupon" }).click();
  expect((await consoleError).text()).toContain("Coupon service unavailable");
});

test("signs in with a password, a token and a cookie", async ({ page, context, shop }) => {
  await page.goto(`${shop.shopUrl}/login`);
  await page.getByLabel("Email").fill("tester@example.com");
  await page.getByLabel("Password").fill("fake-password-123");
  const request = page.waitForRequest("**/api/login");
  await page.getByRole("button", { name: "Sign in" }).click();
  expect((await request).postData()).toContain("fake-password-123");
  await expect(page.getByRole("link", { name: "Demo Tester" })).toBeVisible();
  expect((await context.cookies(shop.shopUrl)).map(({ name }) => name)).toEqual(["sid"]);
});

test("redirects to the latest order", async ({ page, shop }) => {
  await page.goto(shop.shopUrl);
  await page.getByRole("link", { name: "Latest order" }).click();
  await expect(page.getByRole("heading", { name: "Order 8841" })).toBeVisible();
  expect(page.url()).toBe(`${shop.shopUrl}/orders/8841`);
});

test("moves to another site to pay later", async ({ page, shop }) => {
  await openCheckout(page, shop.shopUrl);
  await page.getByRole("button", { name: "Pay later" }).click();
  await expect(page.getByRole("heading", { name: "PayLater" })).toBeVisible();
  expect(page.url()).toBe(`${shop.partnerUrl}/approve`);
});

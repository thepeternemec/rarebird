import { test, expect } from "@playwright/test";

test("landing stays online and app entry shows the next-version pause without backend requests", async ({ page }) => {
  const backendRequests: string[] = [];
  page.on("request", request => { if (/\/(?:api|auth)\//.test(new URL(request.url()).pathname)) backendRequests.push(request.url()); });
  const home = await page.goto("/");
  expect(home?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("TypeSafe AI for markets");
  await expect(page.locator(".rb-home-hero").getByText("App, API and MCP — coming early 2027.", { exact: true })).toBeVisible();
  await expect(page.locator("header").getByRole("link", { name: /sign in|your account/i })).toHaveCount(0);
  if ((page.viewportSize()?.width ?? 1440) < 901) {
    await page.getByRole("button", { name: "Open navigation menu", exact: true }).click();
    await expect(page.getByRole("dialog").getByRole("link", { name: /sign in|your account/i })).toHaveCount(0);
    await page.getByRole("button", { name: "Close navigation menu", exact: true }).click();
  }
  await page.locator(".rb-home-hero").getByRole("link", { name: "Explore market attention", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Coming early 2027.", exact: true })).toBeVisible();
  await expect(page.getByText("We’re building the next version of Rarebird.", { exact: false })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(backendRequests).toEqual([]);
  await page.getByRole("link", { name: "Back to Rarebird", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("TypeSafe AI for markets");
});

test("direct deep links and backend endpoints remain paused", async ({ page, request }) => {
  for (const path of ["/app", "/app/crypto", "/app/stocks?beat=AAPL", "/sign-in", "/docs/quickstart", "/docs/connect", "/connect", "/api", "/api/mcp"]) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: "Coming early 2027.", exact: true })).toBeVisible();
  }
  for (const path of ["/api/health", "/api/cron/ingest", "/api/v3/attention", "/api/mcp"]) {
    const response = await request.get(path);
    expect(response.status()).toBe(503);
    expect(await response.json()).toEqual({ status: "paused", message: "Coming early 2027." });
  }
});

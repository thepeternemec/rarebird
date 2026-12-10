import { test, expect } from "@playwright/test";

test("landing stays online and app entry shows the next-version pause without backend requests", async ({ page }) => {
  const backendRequests: string[] = [];
  page.on("request", request => { if (/\/(?:api|auth)\//.test(new URL(request.url()).pathname)) backendRequests.push(request.url()); });
  const home = await page.goto("/");
  expect(home?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("TypeSafe AI for markets");
  await expect(page.getByText("The app is paused while we build the next version.", { exact: true })).toBeVisible();
  await page.locator(".rb-home-hero").getByRole("link", { name: "Explore market attention", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Rarebird is paused.", exact: true })).toBeVisible();
  await expect(page.getByText("The app will be back when it’s ready.", { exact: false })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(backendRequests).toEqual([]);
  await page.getByRole("link", { name: "Back to Rarebird", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("TypeSafe AI for markets");
});

test("direct deep links and backend endpoints remain paused", async ({ page, request }) => {
  for (const path of ["/app", "/app/crypto", "/app/stocks?beat=AAPL", "/sign-in"]) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: "Rarebird is paused.", exact: true })).toBeVisible();
  }
  for (const path of ["/api/health", "/api/cron/ingest", "/api/v3/attention", "/api/mcp"]) {
    const response = await request.get(path);
    expect(response.status()).toBe(503);
    expect((await response.json()).status).toBe("paused");
  }
});

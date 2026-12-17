import { test, expect } from "@playwright/test";

// Offline fixtures: no provider or paid inference is contacted by this test.
test("market browsing is free of inference; explicit analysis is reused", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/markets", route => route.fulfill({ json: { markets: [{ id: "fixture", question: "Will Bitcoin reach the target?", slug: "fixture", category: "Crypto", outcomes: [{ name: "Yes", price: .62 }, { name: "No", price: .38 }], volume_24h: 25000, liquidity: 8000, price_change_1d: .02, best_bid: .61, best_ask: .63, description: "Resolves using the reference price at the deadline.", end_date: null, resolution_source: "Reference exchange" }] } }));
  await page.route("**/api/markets/news", route => route.fulfill({ json: { headlines: [{ title: "Bitcoin investors reach a milestone", source: "Fixture publisher", url: "https://example.com/story", published_at: new Date().toISOString() }] } }));
  await page.route("**/api/markets/judge", route => { calls++; return route.fulfill({ json: { model: "fixture-model", request_hash: "fixture-request-hash", cached: false, summary: "Fixture analysis, not a real judgment.", results: { headlines: [] } } }); });
  await page.goto("/app/markets");
  await expect(page.getByRole("navigation", { name: "Rarebird workspace" }).getByRole("link")).toHaveCount(3);
  await expect(page.getByRole("heading", { name: "Prediction markets", exact: true })).toBeVisible();
  const heading = await page.getByRole("heading", { name: "Prediction markets", exact: true }).boundingBox();
  expect(heading!.y).toBeLessThan(220);
  const market = page.getByRole("button", { name: /Will Bitcoin reach/ });
  await market.click();
  await expect(page.getByRole("heading", { name: "The resolution rule" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Analyze this story" })).toBeVisible();
  expect(calls).toBe(0);
  await page.getByRole("button", { name: "Analyze this story" }).click();
  await expect(page.getByText("Fixture analysis, not a real judgment.")).toBeVisible();
  expect(calls).toBe(1);
  await market.click(); await market.click();
  await expect(page.getByText("Fixture analysis, not a real judgment.")).toBeVisible();
  expect(calls).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

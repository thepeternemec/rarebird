import { test, expect } from "@playwright/test";

// Offline fixtures: the shared attention feed is the only news source.
test("predictions reuse collected asset evidence and check exact market fit only on request", async ({ page }) => {
  let calls = 0, rss = 0;
  const now = Date.now(), published = new Date(now - 60_000).toISOString(), expires = new Date(now + 3600_000).toISOString();
  const feed = { status: "ready", generated_at: published, valid_until: expires, policy: "combined-asset-attention", version: "1", ranking: [],
    news_discoveries: [{ beat_id: "b_06c91290de1c", ticker: "BTC", label: "Bitcoin", asset: "crypto", known_at: published, expires_at: expires, priority: 82, score_kind: "heuristic_evidence_priority_not_probability", report: {
      report_id: "collected-btc", title: "Bitcoin investors reach a milestone", source: "Fixture publisher", url: "https://example.com/story", published_at: published,
      identity: .99, relevance: .9, novelty: .8, materiality: .7, product: .6, recency_weight: 1, contribution: .6, cluster_reports: 1, model: "stored-asset-model", request_hash: "stored-asset-hash", scored_at: published,
    } }], coverage: { candidate_assets: 1, evaluated_assets: 0, market_assets: 1, news_assets: 1, excluded_assets: 0, truncated: false, worker_status: "ready", worker_last_success_at: published }, limitations: [] };
  await page.route("**/api/markets", route => route.fulfill({ json: { markets: [{ id: "fixture", question: "Will Bitcoin reach the target?", slug: "fixture", category: "Crypto", outcomes: [{ name: "Yes", price: .62 }, { name: "No", price: .38 }], volume_24h: 25000, liquidity: 8000, price_change_1d: .02, best_bid: .61, best_ask: .63, description: "Resolves using the reference price at the deadline.", end_date: null, resolution_source: "Reference exchange" }] } }));
  await page.route("**/api/public/snapshots/attention?*", route => route.fulfill({ json: feed }));
  await page.route("**/api/markets/news", route => { rss++; return route.abort(); });
  await page.route("**/api/markets/judge", route => {
    calls++;
    const body = route.request().postDataJSON();
    expect(body.headlines[0].report_id).toBe("collected-btc");
    expect(body.headlines[0].request_hash).toBe("stored-asset-hash");
    return route.fulfill({ json: { model: "fixture-model", request_hash: "fixture-request-hash", cached: false, summary: "Fixture analysis, not a real judgment.", results: { headlines: [{ report_id: "collected-btc", title: "Bitcoin investors reach a milestone", relevance: .91, exact_market_match: .92 }] } } });
  });
  await page.goto("/app/markets");
  await expect(page.getByRole("navigation", { name: "Rarebird workspace" }).getByRole("link")).toHaveCount(3);
  await expect(page.getByRole("heading", { name: "Will Bitcoin reach the target?", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Resolution rules" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Check market fit", exact: true })).toBeEnabled();
  expect(calls).toBe(0); expect(rss).toBe(0);
  await page.getByRole("button", { name: "Check market fit", exact: true }).click();
  await expect(page.getByText("Fixture analysis, not a real judgment.")).toBeVisible();
  await expect(page.getByText("AI-linked to this resolution", { exact: true })).toBeVisible();
  expect(calls).toBe(1);
  await expect(page.getByRole("button", { name: "Market fit checked", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: /Fixture publisher.*Bitcoin investors/ }).click();
  expect(calls).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

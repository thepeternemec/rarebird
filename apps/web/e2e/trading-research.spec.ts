import { test, expect } from "@playwright/test";

const question = "Will Bitcoin reach the target?";
function savedFeed(expired = false) {
  const now = Date.now(), published = new Date(now - 60_000).toISOString(), expires = new Date(now + 3600_000).toISOString();
  return { status: "ready", generated_at: published, valid_until: expired ? new Date(now - 1000).toISOString() : expires, policy: "combined-asset-attention", version: "1", ranking: [],
    news_discoveries: [
      { id: "collected-btc", title: "Bitcoin investors reach a milestone", priority: 82 },
      { id: "second-btc", title: "Bitcoin reporting has a second development", priority: 70 },
    ].map(item => ({ beat_id: "b_06c91290de1c", ticker: "BTC", label: "Bitcoin", asset: "crypto", known_at: published, expires_at: expires, priority: item.priority, score_kind: "heuristic_evidence_priority_not_probability", report: {
      report_id: item.id, title: item.title, source: "Fixture publisher", url: `https://example.com/${item.id}`, published_at: published,
      identity: .99, relevance: .9, novelty: .8, materiality: .7, product: .6, recency_weight: 1, contribution: .6, cluster_reports: 1, model: "stored-asset-model", request_hash: `stored-${item.id}-hash`, scored_at: published,
    } })), coverage: { candidate_assets: 1, evaluated_assets: 0, market_assets: 1, news_assets: 1, excluded_assets: 0, truncated: false, worker_status: "ready", worker_last_success_at: published }, limitations: [] };
}
const markets = [{ id: "fixture", active: true, closed: false, question, slug: "fixture", event_slug: "fixture-event", category: "Crypto", outcomes: [{ name: "Yes", price: .62 }, { name: "No", price: .38 }], volume_24h: 25000, liquidity: 8000, price_change_1d: .02, best_bid: .61, best_ask: .63, description: "Resolves using the reference price at the deadline.", end_date: null, resolution_source: "Reference exchange" }];

// Offline fixtures: the shared attention feed is the only news source.
test("predictions show story-first candidates, open the clicked report, and check fit only on request", async ({ page }) => {
  let calls = 0, rss = 0;
  await page.route(/\/api\/markets(?:\?.*)?$/, route => route.fulfill({ json: { markets } }));
  await page.route("**/api/public/snapshots/attention?*", route => route.fulfill({ json: savedFeed() }));
  await page.route("**/api/markets/news", route => { rss++; return route.abort(); });
  await page.route("**/api/markets/judge", route => {
    calls++;
    const body = route.request().postDataJSON();
    expect(body.headlines[0].report_id).toBe("collected-btc");
    expect(body.headlines[0].request_hash).toBe("stored-collected-btc-hash");
    expect(body.headlines.map((row: { report_id: string }) => row.report_id)).toEqual(["collected-btc", "second-btc"]);
    return route.fulfill({ json: { model: "fixture-model", request_hash: "fixture-request-hash", cached: false, summary: "Fixture analysis, not a real judgment.", results: { headlines: [{ report_id: "collected-btc", title: "Bitcoin investors reach a milestone", relevance: .91, exact_market_match: .92 }] } } });
  });
  await page.goto("/app/markets");
  const navigation = page.getByRole("navigation", { name: "Rarebird workspace" });
  const tabs = ["Discover", "Crypto", "Stocks", "Prediction markets"];
  const links = navigation.getByRole("link");
  await expect(links).toHaveCount(tabs.length);
  for (const [index, label] of tabs.entries()) await expect(links.nth(index)).toHaveAccessibleName(label);
  await expect(navigation.getByRole("link", { name: "Discover" })).toHaveAttribute("href", "/app");
  await expect(page.getByRole("link", { name: "Open app", exact: true })).toHaveCount(0);
  const attention = page.getByRole("region", { name: "Market attention", exact: true });
  const pause = attention.getByRole("button", { name: "Pause attention feed", exact: true });
  if (await pause.isVisible()) await pause.click();
  await expect(attention.getByRole("link", { name: "Bitcoin investors reach a milestone", exact: true })).toBeVisible();
  await expect(attention.getByRole("link", { name: "Bitcoin reporting has a second development", exact: true })).toBeVisible();
  await expect(attention.getByText("Attention not assessed", { exact: true }).first()).toBeVisible();
  expect(calls).toBe(0); expect(rss).toBe(0);
  const inspector = page.getByRole("complementary", { name: "Report intelligence and attention provenance" });
  await expect(inspector.getByRole("link", { name: "Read original report" })).toHaveAttribute("href", "https://example.com/collected-btc");
  await attention.locator('[data-report-id="second-btc"]').getByRole("button", { name: `Open candidate contract: ${question}`, exact: true }).click();
  await expect(page.getByRole("heading", { name: question, exact: true })).toBeVisible();
  await expect(inspector.getByRole("link", { name: "Read original report" })).toHaveAttribute("href", "https://example.com/second-btc");
  expect(calls).toBe(0); expect(rss).toBe(0);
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
  await page.setViewportSize({ width: 390, height: 844 });
  await attention.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("browse questions with news and step through the same snapshot", async ({ page }) => {
  let reads = 0, paid = 0;
  const second = { ...markets[0]!, id: "another", slug: "another", question: "Will the Fed change rates in December?" };
  await page.route(/\/api\/markets(?:\?.*)?$/, route => {
    reads++;
    return route.fulfill({ json: { markets: [...markets, second] } });
  });
  await page.route("**/api/public/snapshots/attention?*", route => {
    reads++;
    return route.fulfill({ json: savedFeed() });
  });
  await page.route("**/api/markets/judge", route => { paid++; return route.abort(); });
  await page.goto("/app/markets?venue=polymarket");

  const news = page.getByRole("button", { name: "Only markets with news" });
  await expect(news).toContainText("1 with news");
  if (await news.getAttribute("aria-pressed") === "true") await news.click();
  await news.click();
  await expect(news).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".prediction-market-choice")).toHaveCount(1);
  await expect(page.locator("#market-research h1")).toHaveText(question);
  await news.click();

  await page.getByRole("button", { name: "Next market" }).click();
  await expect(page.locator("#market-research h1")).toHaveText(second.question);
  await expect(page).toHaveURL(/contract=polymarket%3Aanother/);
  await page.getByRole("button", { name: "Previous market" }).click();
  await expect(page.locator("#market-research h1")).toHaveText(question);
  if (page.viewportSize()!.width <= 760) {
    const trigger = page.getByRole("button", { name: "Choose market" });
    await trigger.click();
    const sheet = page.getByRole("dialog", { name: "Choose a prediction market" });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Close market list" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await trigger.click();
    await sheet.getByRole("button", { name: /Fed change rates/ }).click();
    await expect(sheet).toHaveCount(0);
    await expect(page.locator("#market-research h1")).toHaveText(second.question);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(reads).toBe(2);
  expect(paid).toBe(0);
});

test("prediction stories slide left with pause, keyboard and reduced-motion safeguards", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.route(/\/api\/markets(?:\?.*)?$/, route => route.fulfill({ json: { markets } }));
  await page.route("**/api/public/snapshots/attention?*", route => route.fulfill({ json: savedFeed() }));
  await page.route("**/api/markets/judge", route => route.abort());
  await page.route("**/api/markets/news", route => route.abort());
  await page.goto("/app/markets");
  const attention = page.getByRole("region", { name: "Market attention", exact: true });
  const track = attention.locator(".ha-track");
  const x = () => track.evaluate(el => new DOMMatrixReadOnly(getComputedStyle(el).transform).m41);
  await expect(track).toHaveCSS("animation-name", "ha-roll-left");
  const start = await x();
  await expect.poll(x).toBeLessThan(start - 5);
  await attention.getByRole("button", { name: "Pause attention feed", exact: true }).click();
  await expect(track).toHaveCSS("animation-play-state", "paused");
  await attention.getByRole("button", { name: "Resume attention feed", exact: true }).click();
  await page.mouse.move(0, 0);
  await expect(track).toHaveCSS("animation-play-state", "running");
  await attention.getByRole("button", { name: /^All collected stories/ }).focus();
  await page.keyboard.press("Tab");
  await expect(track).toHaveCSS("animation-name", "none");
  await expect(attention.locator(".ha-group-copy")).toBeHidden();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(track).toHaveCSS("animation-name", "none");
  await expect(attention.locator(".ha-repeat").first()).toBeHidden();
  await expect(attention.locator("[data-report-id]")).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("expired collected feed supplies no attention stories or candidate buttons", async ({ page }) => {
  let calls = 0;
  await page.route(/\/api\/markets(?:\?.*)?$/, route => route.fulfill({ json: { markets } }));
  await page.route("**/api/public/snapshots/attention?*", route => route.fulfill({ json: savedFeed(true) }));
  await page.route("**/api/markets/judge", route => { calls++; return route.abort(); });
  await page.route("**/api/markets/news", route => route.abort());
  await page.goto("/app/markets");
  const attention = page.getByRole("region", { name: "Market attention", exact: true });
  await expect(attention.getByRole("heading", { name: "Market attention", exact: true })).toBeVisible();
  await expect(attention.getByText(/No unexpired accepted stories/)).toBeVisible();
  await expect(attention.locator("[data-report-id]")).toHaveCount(0);
  await expect(attention.getByRole("button", { name: /^Open candidate contract:/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Check market fit", exact: true })).toBeDisabled();
  expect(calls).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("prediction feed defaults to contract-linked reports with explicit Polymarket links", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  let judge = 0, rss = 0;
  const data = savedFeed(), original = data.news_discoveries[0];
  data.news_discoveries.push({ ...original, beat_id: "b_test_equity", ticker: "SPXC", label: "SPX Technologies", asset: "equity", report: { ...original.report, report_id: "unlinked-equity", title: "TEST ONLY unrelated equity acquisition", url: "https://example.com/unlinked-equity" } });
  await page.route(/\/api\/markets(?:\?.*)?$/, route => route.fulfill({ json: { markets } }));
  await page.route("**/api/public/snapshots/attention?*", route => route.fulfill({ json: data }));
  await page.route("**/api/markets/judge", route => { judge++; return route.abort(); });
  await page.route("**/api/markets/news", route => { rss++; return route.abort(); });
  await page.goto("/app/markets");
  const attention = page.getByRole("region", { name: "Market attention", exact: true });
  await expect(attention.locator("[data-report-id]")).toHaveCount(2);
  await expect(attention.locator('[data-report-id="unlinked-equity"]')).toHaveCount(0);
  const card = attention.locator('[data-report-id="collected-btc"]');
  await expect(card.getByRole("link", { name: `Open on Polymarket: ${question}`, exact: true })).toHaveAttribute("href", "https://polymarket.com/event/fixture-event/fixture");
  await expect(card.getByRole("link", { name: `Open on Polymarket: ${question}`, exact: true })).toHaveAttribute("target", "_blank");
  await expect(card.getByRole("link", { name: "Bitcoin investors reach a milestone", exact: true })).toHaveAttribute("href", "https://example.com/collected-btc");
  await attention.getByRole("button", { name: /^All collected stories/ }).click();
  await expect(attention.locator("[data-report-id]")).toHaveCount(3);
  await expect(attention.locator('[data-report-id="unlinked-equity"]')).toContainText("No candidate contract in the loaded snapshot");
  await attention.getByRole("button", { name: /^With Polymarket candidates/ }).click();
  await expect(attention.locator("[data-report-id]")).toHaveCount(2);
  expect(judge).toBe(0); expect(rss).toBe(0);
});

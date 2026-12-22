import { test, expect, AT, polymarketSnapshot, hyperliquidFixture } from "./fixtures";
import { attentionFixture } from "./attention-fixtures";
import { expectNoHorizontalOverflow, expectWithinViewportX } from "./assertions";

const feedName = "Questions worth watching.";
const attentionReads = [
  { path: "/api/v2/attention", search: "?limit=50" },
];
const sortedReads = (reads: typeof attentionReads) => [...reads].sort((a, b) => `${a.path}${a.search}`.localeCompare(`${b.path}${b.search}`));
const homeReads = sortedReads([{ path: "/api/markets", search: "?include=hyperliquid" }, ...attentionReads]);

test("home reads one snapshot per feed, ranks valid contracts, preserves actual prices and exact external links", async ({ page, api }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Compare venues" }).click();
  const feed = page.getByRole("region", { name: feedName, exact: true });
  await expect(feed).toHaveAttribute("data-state", "ready");
  const cards = feed.locator(".pm-market-card:not(.hip-contract)");
  await expect(cards).toHaveCount(8);
  const hip = feed.locator(".hip-contract");
  await expect(hip).toHaveCount(1);
  await expect(hip).toContainText("48.9¢");
  await expect(hip).toContainText("45.2¢");
  await expect(hip).toContainText("52.6¢");
  await expect(hip).toHaveAttribute("href", "/app/markets?venue=hyperliquid&contract=hyperliquid%3A76193%3A0&side=0#hyperliquid-contract");
  await expect(feed.locator(".perp-strip")).toContainText("$46,020");
  await expect(feed.locator(".perp-strip")).toContainText("-0.0004%");
  await expectWithinViewportX(hip);
  await page.locator(".venue-more summary").click();
  await expect(cards.locator("h3")).toHaveText(Array.from({ length: 8 }, (_, index) => `TEST ONLY: prediction market ${10 - index}?`));
  await expect(cards.first()).toHaveAttribute("href", "https://polymarket.com/event/event%20%2F%20parent%3F/market%20%2F%20ten%3F");
  await expect(cards.nth(1)).toHaveAttribute("href", "https://polymarket.com/market/fixture-contract-9");
  await expect(cards.first()).toHaveAttribute("target", "_blank");
  await expect(cards.first()).toHaveAttribute("rel", /noopener/);
  await expect(cards.first()).toHaveAttribute("rel", /noreferrer/);
  await expect(cards.first()).toContainText("Team A");
  await expect(cards.first().locator(".pm-market-price strong")).toHaveText("62%");
  await expect(cards.first()).toContainText("+2.0 pp");
  await expect(cards.first()).toContainText("$100K");
  await expect(cards.nth(1).locator(".pm-market-price strong")).toHaveText("0%");
  await expect(cards.nth(1)).toContainText("0.0 pp");
  await expect(cards.nth(2).locator(".pm-market-metrics b").first()).toHaveText("—");
  await expect(feed).toContainText("shared 5-minute cache");
  await expect(feed).not.toContainText(/Attention score|AI match|Leans YES|Example data|excluded market/);
  for (const card of await cards.all()) await expectWithinViewportX(card);
  await expect.poll(() => sortedReads(api.reads)).toEqual(homeReads);
  expect(api.evaluations).toBe(0);
  await expectNoHorizontalOverflow(page);
});

test("loading stays honest; expiry and focus do not fetch, and only explicit Refresh reads again", async ({ page, api }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.install({ time: new Date(AT) });
  let calls = 0, release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/markets?include=hyperliquid", async route => {
    calls++;
    if (calls === 1) await held;
    // A refresh is current only when the upstream snapshot really advanced.
    const generated_at = calls === 1 ? AT : new Date(Date.parse(AT) + 360_000).toISOString();
    await route.fulfill({ json: { ...polymarketSnapshot(), generated_at } });
  });
  try {
    await page.goto("/");
    await page.getByRole("button", { name: "Compare venues" }).click();
    const feed = page.getByRole("region", { name: feedName, exact: true });
    await expect(feed.locator("#polymarket").getByRole("status")).toContainText("Reading Polymarket");
    await expect(feed.locator(".pm-market-card:not(.hip-contract)")).toHaveCount(0);
    await expect(feed.getByRole("button", { name: "Refresh both market feeds" })).toBeDisabled();
    expect(calls).toBe(1);
    release();
    await expect(feed).toHaveAttribute("data-state", "ready");
    await page.getByRole("button", { name: "Stocks & crypto" }).click();
    for (const name of ["Stock attention", "Crypto attention"]) {
      await expect(page.getByRole("region", { name, exact: true })).toHaveAttribute("data-state", "ready");
    }
    await page.getByRole("button", { name: "Compare venues" }).click();
    await page.clock.fastForward(360_000);
    await expect(feed.locator("#polymarket").getByRole("status")).toContainText("Snapshot may be out of date");
    await page.evaluate(() => {
      window.dispatchEvent(new Event("focus"));
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.getByRole("link", { name: "How it works", exact: true }).first().click();
    expect(calls).toBe(1);
    await feed.getByRole("button", { name: "Refresh both market feeds" }).click();
    await expect(feed).toHaveAttribute("data-state", "ready");
    await expect(feed.locator("#polymarket").getByRole("status")).toContainText("Snapshot loaded");
    expect(calls).toBe(2);
    // The mocked venue route is separate. Only the explicit refresh reads attention again.
    await expect.poll(() => sortedReads(api.reads)).toEqual(sortedReads([...attentionReads, ...attentionReads]));
    expect(api.evaluations).toBe(0);
  } finally { release(); }
});

for (const mode of ["http-error", "malformed", "empty"] as const) {
  test(`home ${mode} is not replaced with invented odds and can be refreshed`, async ({ page }) => {
    let recovered = false;
    await page.route("**/api/markets?include=hyperliquid", route => recovered
      ? route.fulfill({ json: polymarketSnapshot() })
      : mode === "http-error" ? route.fulfill({ status: 502, json: { error: "TEST_ONLY_unavailable" } })
        : route.fulfill({ json: mode === "malformed" ? { markets: null } : { markets: [] } }));
    await page.goto("/");
    await page.getByRole("button", { name: "Compare venues" }).click();
    const feed = page.getByRole("region", { name: feedName, exact: true });
    await expect(feed).toHaveAttribute("data-state", mode === "empty" ? "ready" : "error");
    await expect(feed.locator(".pm-market-card:not(.hip-contract)")).toHaveCount(0);
    await expect(feed).toContainText(mode === "empty" ? "No open markets in this snapshot." : "no sample odds are shown");
    await expect(feed.getByRole("link", { name: "Open Polymarket", exact: true })).toHaveAttribute("href", "https://polymarket.com");
    recovered = true;
    await feed.getByRole("button", { name: "Refresh both market feeds" }).click();
    await expect(feed.locator(".pm-market-card:not(.hip-contract)")).toHaveCount(8);
    await expect(feed).toHaveAttribute("data-state", "ready");
    await expectNoHorizontalOverflow(page);
  });
}

test("the clouds drift independently, pause offscreen, respect reduced motion and add no reads", async ({ page, api }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const hero = page.locator("[data-page-hero]");
  await expect(hero.getByRole("link", { name: "Explore signals" })).toHaveAttribute("href", "/app");
  await expect(hero).not.toContainText(/token drop|airdrop/i);
  const sky = hero.locator(".flight-sky");
  await expect(sky.locator(".flight-cloud").first()).toHaveCSS("background-image", /cumulus\.webp/);
  const clouds = hero.locator(".flight-sky .flight-cloud");
  await expect(clouds).toHaveCount(2);
  for (const cloud of await clouds.all()) {
    await expect(cloud).toHaveCSS("animation-name", "cloud-drift");
    await expect(cloud).toHaveCSS("animation-iteration-count", "infinite");
  }
  const durations = await clouds.evaluateAll(nodes => nodes.map(node => getComputedStyle(node).animationDuration));
  expect(new Set(durations).size).toBe(2);
  const expectState = (state: "running" | "paused") => expect.poll(() =>
    clouds.evaluateAll(nodes => nodes.map(node => getComputedStyle(node).animationPlayState))
  ).toEqual([state, state]);
  const positions = () => clouds.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().x));
  await expectState("running");
  const start = await positions();
  await expect.poll(async () => (await positions()).filter((x, i) => Math.abs(x - start[i]!) > 1)).toHaveLength(2);
  await expectNoHorizontalOverflow(page);

  await hero.getByRole("button", { name: "Pause cloud motion" }).click();
  await expectState("paused");
  await hero.getByRole("button", { name: "Play cloud motion" }).click();
  await expectState("running");
  await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
  await expectState("paused");
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await expectState("running");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(hero.getByRole("button", { name: /cloud motion/ })).toBeHidden();
  for (const cloud of await clouds.all()) await expect(cloud).toHaveCSS("animation-name", "none");
  await expect(sky).toHaveCSS("animation-name", "none");
  await expect(sky).toBeVisible();
  expect(sortedReads(api.reads)).toEqual(homeReads);
  expect(api.evaluations).toBe(0);
  await expectNoHorizontalOverflow(page);
});

test("browse distinct market questions and compare a manual quote locally", async ({ page, api }) => {
  const snapshot = polymarketSnapshot();
  snapshot.markets[1]!.event_slug = "another-event";
  let reads = 0;
  await page.route("**/api/markets?include=hyperliquid", route => {
    reads++;
    return route.fulfill({ json: snapshot });
  });
  await page.goto("/");
  const deck = page.getByRole("region", { name: "Prediction market comparisons" });
  await expect(deck.locator(".pick-card")).toHaveCount(2);
  const primary = deck.locator(".pick-card").first();
  await expect(primary).toContainText("prediction market 1?");
  await deck.getByRole("button", { name: "Next question" }).click();
  await expect(primary).toContainText("prediction market 2?");
  await primary.click();
  const dialog = page.getByRole("dialog", { name: "Compare odds" });
  await dialog.getByLabel("Kalshi Yes price in cents").fill("45");
  await expect(dialog.getByRole("status")).toContainText("+5 pp");
  await expect(dialog).toContainText("excludes fees and spreads");
  await expectNoHorizontalOverflow(page);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(reads).toBe(1);
  expect(api.evaluations).toBe(0);
  expect(api.blockedWrites).toEqual([]);
});

test("top stories keep attribution, deep links and sharing without calling a model", async ({ page, api }) => {
  await page.goto("/");
  const preview = page.locator(".flight-signal").first();
  await expect(preview).toContainText("NVDA");
  await expect(preview).not.toContainText("Early signal");
  await expect(preview.getByRole("link", { name: /TEST ONLY publisher/ })).toHaveAttribute("href", "https://example.test/report");
  await expect(preview.getByRole("link", { name: "View signal" })).toHaveAttribute("href", /\/app\/stocks\?beat=.+#asset-window/);
  await preview.getByRole("button", { name: "Share NVDA signal" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  expect(sortedReads(api.reads)).toEqual(homeReads);
  expect(api.evaluations).toBe(0);
  expect(api.blockedWrites).toEqual([]);
});

test("expired market quotes retire locally even while comparing", async ({ page, api }) => {
  await page.clock.install({ time: new Date(AT) });
  await page.goto("/");
  await page.locator(".pick-card").first().click();
  await page.clock.fastForward(5 * 60_000 + 50);
  await expect(page.locator(".pick-card")).toHaveCount(0);
  await expect(page.getByLabel("Kalshi Yes price in cents")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toContainText(/expired|refresh/i);
  expect(sortedReads(api.reads)).toEqual(homeReads);
  expect(api.evaluations).toBe(0);
});

test("price watch on a first-hour discovery does not promote missing odds to a pair", async ({ page, api }) => {
  const snapshot = attentionFixture("crypto");
  const asset = snapshot.ranking[0]!, report = asset.news[0]!;
  report.title = "Bitcoin ETF enters final review";
  asset.development = { phase: "developing", report_id: report.report_id, published_at: report.published_at,
    valid_until: snapshot.valid_until, priority: 58, prior_report_id: null, next_check: "Check the filing.",
    price_watch: { valid_until: new Date(Date.parse(AT) + 15_000).toISOString(),
      minute_prices: { source: "hyperliquid_perp", from: report.published_at, through: AT, count: 3, range_percent: .18 } } };
  await page.route("**/api/{v2,public/snapshots}/attention?**", route => route.fulfill({ json: snapshot }));
  await page.goto("/");
  const card = page.locator(".flight-signal").first();
  await expect(card).toContainText("Price watch");
  await expect(card).toContainText("Odds unverified");
  await expect(card).not.toContainText("Early signal");
  await expectNoHorizontalOverflow(page);
  await page.clock.setFixedTime(new Date(Date.parse(AT) + 16_000));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(card).not.toContainText("Price watch");
  expect(api.evaluations).toBe(0);
});

test("Polymarket pairs one report with a real outcome and preserves the exact contract without inference", async ({ page, api }) => {
  const snapshot = polymarketSnapshot();
  const attention = attentionFixture();
  Object.assign(attention.coverage, { news_requests: 17, news_succeeded: 17, worker_status: "ready", pending_mappings: 0, truncated: true });
  await page.route("**/api/{v2,public/snapshots}/attention?**", route => route.fulfill({ json: attention }));
  const question = "Will NVIDIA reach the target by Friday?";
  const contract = { ...snapshot.markets[9]!, question, description: "TEST ONLY: use the closing price on Friday." };
  await page.route("**/api/markets?include=hyperliquid", route => route.fulfill({ json: { ...snapshot, markets: [contract] } }));
  await page.goto("/");
  await expect(page.locator(".story-meta")).toContainText("17/17 news checks · Result limit reached");
  await page.getByRole("button", { name: "Polymarket", exact: true }).click();
  await expect(page.locator(".story-meta")).toContainText("17/17 news checks · Result limit reached");
  const story = page.locator(".story-card");
  await expect(story).toContainText(question);
  await expect(story).toContainText("Team A price");
  await expect(story).toContainText("62.0¢");
  await expect(story).toContainText("+2.0 pp");
  await expect(story.locator(".story-link")).toHaveAttribute("href", "https://example.test/report");
  await expect(story.getByRole("link", { name: "Review this market" })).toHaveAttribute("href", "/app/markets?contract=polymarket%3Atest-prediction-10&side=0#market-research");
  await story.locator("summary").click();
  await expect(story.getByText("TEST ONLY: use the closing price on Friday.")).toBeVisible();
  await story.getByRole("button", { name: "Share Team A signal" }).click();
  await expect(page.getByRole("dialog")).toContainText(question);
  await page.keyboard.press("Escape");
  await page.locator("summary").filter({ hasText: "token announcement" }).click();
  await expect(page.locator("#airdrop")).toBeInViewport();
  await expect(page.locator("#pricing")).toContainText("$3.99");
  await expect(page.locator("#airdrop")).toContainText("Christmas 2026");
  await expectNoHorizontalOverflow(page);
  expect(api.evaluations).toBe(0);
  expect(api.blockedWrites).toEqual([]);
});

test("server HTML keeps hero navigation and native FAQs usable without scripts, not fake market examples", async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, javaScriptEnabled: false });
  try {
    await page.goto("/");
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.getByRole("link", { name: "Explore Polymarket", exact: true })).toHaveAttribute("href", "/app/markets?venue=polymarket");
    const question = page.locator("summary").filter({ hasText: "60¢" });
    await question.click();
    await expect(page.getByText(/TypeSafe AI evaluates/)).toBeVisible();
    await expect(page.locator(".pm-market-card")).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Market feed", exact: true })).not.toContainText("Example data");
  } finally { await page.close(); }
});

test("Hyperliquid stays usable through Polymarket failure then expires without polling", async ({ page }) => {
  await page.clock.install({ time: new Date(AT) });
  let calls = 0;
  await page.route("**/api/markets?include=hyperliquid", route => {
    calls++;
    const hyperliquid = { ...hyperliquidFixture(), valid_until: new Date(Date.parse(AT) + 60000).toISOString() };
    return route.fulfill({ json: { markets: [], polymarket: { status: "unavailable" }, hyperliquid } });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Compare venues" }).click();
  await expect(page.locator("#polymarket")).toContainText("Feed unavailable");
  await expect(page.locator(".hip-contract")).toBeVisible();
  await expect(page.locator(".perp-strip")).toBeVisible();
  await page.clock.fastForward(61000);
  await expect(page.locator(".hip-contract, .perp-strip")).toHaveCount(0);
  await expect(page.locator("#hyperliquid")).toContainText("Snapshot unavailable");
  expect(calls).toBe(1);
});

test("app research keeps the contract and quote when closing the Kalshi comparison", async ({page, api}) => {
  await page.goto("/app/markets?venue=polymarket&contract=polymarket%3Atest-prediction-1&side=0");
  const trigger = page.getByRole("button", { name: "Compare with Kalshi" });
  await expect(trigger).toBeVisible();
  const reads = api.reads.length;
  const url = page.url();
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Compare odds" });
  await dialog.getByLabel("Kalshi Yes price in cents").fill("55");
  await expect(dialog.getByRole("status")).toContainText("-5 pp");
  await dialog.getByRole("button", { name: "Back to market research" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(url);
  await expect(trigger).toBeFocused();
  expect(api.reads.length).toBe(reads);
  expect(api.evaluations).toBe(0);
  expect(api.blockedWrites).toEqual([]);
});

test("app and guide share the moving sky and an accessible pause control", async ({page, api}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  for (const path of ["/app", "/app/markets", "/app/crypto", "/app/stocks", "/docs", "/pricing"]) {
    await page.goto(path);
    const cloud = page.locator(".flight-cloud").first();
    await expect(cloud).toHaveCSS("animation-play-state", "running");
    await page.getByRole("button", {name:"Pause cloud motion"}).click();
    await expect(cloud).toHaveCSS("animation-play-state", "paused");
    await expectNoHorizontalOverflow(page);
  }
  expect(api.evaluations).toBe(0);
  expect(api.blockedWrites).toEqual([]);
});

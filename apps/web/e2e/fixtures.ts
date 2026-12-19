import { test as base, expect, type Route } from "@playwright/test";
import type { AssetEngineResponse, CryptoMarketsPayload, DiscoveryFeed, Sourced, StockScreenerFeed } from "@rarebird/contracts";
import type { ResearchStockQuotes } from "@rarebird/api";
import { spotlightFixture } from "./spotlight-fixtures";
import { attentionFixture } from "./attention-fixtures";
import { eventFixture, type EventScenario } from "./event-fixtures";

/** Synthetic, TEST-ONLY observations. They are never installed in application code. */
export const AT = "2026-11-30T15:00:00.000Z";
export const PUBLISHED_AT = "2026-11-30T14:30:00.000Z";
export const COLLECTED_AT = "2026-11-30T14:55:00.000Z";
export const PRICE_HISTORY = [60_120, 61_240, 60_610, 62_770, 61_900, 63_456.78];
const stockSymbols = ["NVDA", "AAPL", "MSFT", "AMZN", "GOOGL", "TSLA"];

// Public, stable catalog IDs verified against contracts/src/seed.ts. Keep these fixtures
// self-contained: contracts is ESM-only, while the web workspace's Playwright runner is CJS.
// A changed asset mapping should fail a browser identity/link test, not silently pick a new ID.
type FixtureAsset = { beat_id: string; label: string; ticker: string; asset: "equity" | "crypto" };
const fixtureAssets: FixtureAsset[] = [
  { beat_id: "b_bb964843350e", label: "NVIDIA", ticker: "NVDA", asset: "equity" },
  { beat_id: "b_7d5acdda6186", label: "Apple", ticker: "AAPL", asset: "equity" },
  { beat_id: "b_a723a1d2787f", label: "Microsoft", ticker: "MSFT", asset: "equity" },
  { beat_id: "b_65a082c51b47", label: "Amazon", ticker: "AMZN", asset: "equity" },
  { beat_id: "b_c0c3f9282a94", label: "Alphabet", ticker: "GOOGL", asset: "equity" },
  { beat_id: "b_3f8a25c6e1b7", label: "Tesla", ticker: "TSLA", asset: "equity" },
  { beat_id: "b_06c91290de1c", label: "Bitcoin", ticker: "BTC", asset: "crypto" },
  { beat_id: "b_edbc5b5af755", label: "Ethereum", ticker: "ETH", asset: "crypto" },
];
function seed(ticker: string, asset: "equity" | "crypto") {
  const item = fixtureAssets.find(row => row.ticker === ticker && row.asset === asset);
  if (!item) throw new Error(`No test fixture for ${asset} ${ticker}`);
  return item;
}
export const NVDA = seed("NVDA", "equity");
export const AAPL = seed("AAPL", "equity");
export const BTC = seed("BTC", "crypto");
export const ETH = seed("ETH", "crypto");

/** Deliberately unsorted contracts plus invalid high-volume rows: test data only. */
export function polymarketSnapshot() {
  const markets = Array.from({ length: 10 }, (_, index) => ({
    id: `test-prediction-${index + 1}`,
    question: `TEST ONLY: prediction market ${index + 1}?`,
    slug: index === 9 ? "market / ten?" : `fixture-contract-${index + 1}`,
    event_slug: index === 9 ? "event / parent?" : index === 8 ? null : "fixture-event",
    active: true, closed: false, archived: false, accepting_orders: true,
    end_date: "2027-11-30T15:00:00.000Z",
    outcomes: [{ name: index === 9 ? "Team A" : "Yes", price: index === 9 ? .62 : index === 8 ? 0 : .5 }, { name: index === 9 ? "Team B" : "No", price: index === 9 ? .38 : index === 8 ? 1 : .5 }],
    volume_24h: (index + 1) * 10000, price_change_1d: index === 9 ? .02 : index === 8 ? 0 : index === 7 ? null : -.01,
  }));
  const base = markets[0]!;
  const excluded = [
    { active: false }, { closed: true }, { archived: true }, { accepting_orders: false },
    { active: null }, { closed: null }, { slug: " " }, { end_date: "2026-01-01T00:00:00.000Z" },
    { outcomes: [{ name: "Yes", price: 1.2 }, { name: "No", price: -.2 }] },
  ].map((patch, index) => ({ ...base, id: `test-excluded-${index}`, question: `TEST ONLY: excluded market ${index}`, volume_24h: 1e9, ...patch }));
  return { generated_at: AT, source: "TEST ONLY: Polymarket fixture", markets: [...markets, ...excluded, { ...markets[9]!, volume_24h: 1e10 }] };
}

/** TEST ONLY: bounded Hyperliquid snapshot with the proposal's 100-share example. */
export function hyperliquidFixture() {
  const observed = AT, expiry = "2026-12-01T09:30:00.000Z", valid_until = "2026-11-30T16:00:00.000Z";
  const rule = { kind: "recurring_price_binary", comparison: "above", settlement_kind: "mark",
    settlement_reference: "BTC Hyperliquid perp mark price at expiry", averaging_seconds: null, period: "1d",
    verified_against: "https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint" };
  const underlying = {
    venue: "hyperliquid", beat_id: BTC.beat_id, ticker: "BTC", label: "Bitcoin", observed_at: observed, timestamp_basis: "receipt",
    mark_price: 46020, oracle_price: 44500, funding_rate: -0.0000037102, funding_interval_hours: 1,
    open_interest: 10000, open_interest_unit: "base_asset", day_notional_volume: 123456789.12, day_notional_volume_unit: "USD",
    source_url: "https://api.hyperliquid.xyz/info", move_percent: .6087, move_window_seconds: 600,
    positioning_changed: true, open_interest_change_percent: 3.2, open_interest_window_seconds: 600,
    open_interest_baseline_at: "2026-11-30T14:50:00.000Z",
  };
  const levels = {
    bids: [{ price_cents: 45.2, shares: 100, orders: 2 }, { price_cents: 45, shares: 50, orders: 1 }],
    asks: [{ price_cents: 52.6, shares: 40, orders: 1 }, { price_cents: 53.8, shares: 26, orders: 1 }, { price_cents: 54.9, shares: 50, orders: 4 }],
  };
  return {
    version: 1, venue: "hyperliquid", status: "ready", generated_at: observed, valid_until,
    source: { name: "Hyperliquid public info API", url: "https://api.hyperliquid.xyz/info", outcomes_url: "https://app.hyperliquid.xyz/outcomes",
      documentation_url: "https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint", read_only: true },
    notes: [], coverage: { scope: "TEST ONLY bounded preview", bounded: true, contracts: 1, contexts: 1 }, perps: [underlying],
    diagnostics: { requests: 3, bytes: 5000, duration_ms: 80, dropped_rows: 1 },
    contracts: [{
      venue: "hyperliquid", key: "hyperliquid:76193:0", id: "hyperliquid:76193:0", outcome_id: 76193, side_index: 0, side_label: "Yes",
      coin: "#761930", asset_id: 100761930, underlying_symbol: "BTC", beat_id: BTC.beat_id, ticker: "BTC", asset_label: "Bitcoin",
      question: "Will the BTC Hyperliquid perp mark price be above $46000 at expiry?", threshold: "46000", expiry,
      side_labels: ["Yes", "No"], rule_hash: "TEST_ONLY_rule_hash", rule, venue_name: null, deployer: null, venue_url: null,
      source_url: "https://api.hyperliquid.xyz/info", observed_at: observed, book_observed_at: observed, valid_until, underlying, book: levels,
      quote: { best_bid_cents: 45.2, best_ask_cents: 52.6, midpoint_cents: 48.9, spread_cents: 7.4, best_bid_shares: 100, best_ask_shares: 40,
        offered_shares: 116, offered_unit: "shares", thin_book: { active: true, spread_above_3_cents: true, offered_below_100_shares: false },
        fill_estimate: { requested_shares: 100, filled_shares: 100, complete: true, total_cost_usdc: 53.694, average_price_cents: 53.694 } },
      signals: {
        near_threshold: { active: true, distance_percent: .04347826, reference_price: 46020 },
        odds_moved: { change_pp: -1.2, from_midpoint_cents: 50.1, to_midpoint_cents: 48.9, elapsed_seconds: 600,
          from_observed_at: "2026-11-30T14:50:00.000Z", to_observed_at: observed },
        underlying_move: { change_percent: .6087, elapsed_seconds: 600, from_observed_at: "2026-11-30T14:50:00.000Z", to_observed_at: observed,
          from_mark_observed_at: "2026-11-30T14:50:00.000Z", to_mark_observed_at: observed, aligned: true },
        worth_reviewing: { active: false, suppressed_by_thin_book: true },
      },
    }],
  };
}

export const HEADLINES = {
  [NVDA.beat_id]: "Fixture report: NVIDIA expands its developer program",
  [AAPL.beat_id]: "Fixture report: Apple announces a supplier update",
  [BTC.beat_id]: "Fixture report: Bitcoin developers discuss a protocol proposal",
  [ETH.beat_id]: "Fixture report: Ethereum developers publish a testing update",
} as Record<string, string>;
export const originalURL = (beatId: string) => `https://news.google.com/rss/articles/fixture-${beatId}-original?oc=5`;
export const relatedURL = (beatId: string) => `https://news.google.com/rss/articles/fixture-${beatId}-follow-up?oc=5`;

export type Scenario = {
  attentionAsset?: "crypto" | "equity";
  events?: EventScenario | "http_error";
  engine?: "available" | "unavailable";
  stockQuotes?: "available" | "unavailable" | "empty" | "midpoint-only";
  crypto?: "available" | "unavailable";
  history?: "available" | "none";
  reporting?: "available" | "unavailable" | "empty";
  discovery?: "available" | "unavailable" | "empty";
};
export type ApiHarness = {
  evaluations: number;
  reads: Array<{ path: string; search: string }>;
  blockedWrites: string[];
  unexpectedReads: string[];
};

export function stockQuotes(mode: Scenario["stockQuotes"] = "available"): ResearchStockQuotes {
  const result: ResearchStockQuotes = {
    source: "alpaca", feed: "iex", coverage: "IEX exchange only; test fixture, not consolidated SIP coverage.",
    fetched_at: AT, quotes: {}, prices: {},
  };
  if (mode === "empty") return result;
  const values = [184.32, 237.81, 512.64, 222.44, 199.75, 315.40];
  const changes = [2.75, -1.25, 0.34, 0, 1.40, -2.10];
  stockSymbols.forEach((symbol, index) => {
    const id = seed(symbol, "equity").beat_id;
    const price = values[index]!;
    result.quotes[id] = { symbol, bid: +(price - 0.02).toFixed(2), ask: +(price + 0.02).toFixed(2), midpoint: price, observed_at: AT };
    if (mode !== "midpoint-only") result.prices![id] = { symbol, price, kind: "trade", observed_at: AT, change_percent: changes[index]! };
  });
  return result;
}

export function cryptoMarkets(scenario: Scenario = {}): Sourced<CryptoMarketsPayload> {
  return {
    source: "coingecko", source_url: "https://www.coingecko.com/", fetched_at: AT, ttl_seconds: 300,
    freshness: { status: "fresh", age_seconds: 0, refresh_in_seconds: 120 },
    data: {
      coverage: "market_cap_ranked",
      assets: [
        { id: "bitcoin", symbol: "btc", name: "Bitcoin", rank: 1, icon_url: null, price_usd: 63_456.78, market_cap_usd: 1_250_000_000_000, volume_24h_usd: 28_000_000_000, change_1h: 0.004, change_24h: 0.0234, change_7d: 0.055, sparkline_7d: [...PRICE_HISTORY], observed_at: AT },
        { id: "ethereum", symbol: "eth", name: "Ethereum", rank: 2, icon_url: null, price_usd: 3_246.19, market_cap_usd: 390_000_000_000, volume_24h_usd: 12_000_000_000, change_1h: -0.002, change_24h: -0.0125, change_7d: -0.035, sparkline_7d: [3400, 3330, 3375, 3290, 3310, 3246.19], observed_at: AT },
        { id: "solana", symbol: "sol", name: "Solana", rank: 3, icon_url: null, price_usd: 149.25, market_cap_usd: 68_000_000_000, volume_24h_usd: 2_600_000_000, change_1h: 0, change_24h: 0.0345, change_7d: 0.06, sparkline_7d: [139, 141, 140, 145, 143, 149.25], observed_at: AT },
      ].map(coin => scenario.history === "none" ? { ...coin, sparkline_7d: [] } : coin),
    },
  };
}

function screener(): StockScreenerFeed {
  const universe = stockSymbols.map(symbol => {
    const row = seed(symbol, "equity");
    return { symbol, label: row.label, beat_id: row.beat_id };
  });
  return {
    generated_at: AT, policy: "stock-relative-strength-v1", status: "market_closed", benchmark: "SPY",
    message: "Test fixture: the stock screening session is closed. Price and news reads have independent coverage.",
    source: { provider: "alpaca", feed: "iex", coverage: "IEX exchange only", mode: "scheduled", last_scan_at: AT },
    delivery: { configured: false, pending: 0, delivered: 0, failed: 0 },
    universe,
    coverage: universe.map(stock => ({ ...stock, state: "data_hold", reason_code: "market_closed", reason: "Awaiting the next observed session; not a qualifying setup.", metrics: null })),
    coverage_counts: { screened: 0, warming_up: 0, held: universe.length, with_measurement: 0 },
    active: [], recent: [], events: [], next_cursor: "0", has_more: false,
    evaluation: { observed: 0, pending: 0, missing: 0, mean_cost_scenario_bps: null },
    limitations: ["Synthetic test fixture. Held measurements are not current setups; no notifications or execution are configured."],
  };
}

function reporting(beatId: string, empty: boolean) {
  const lead = {
    id: `fixture-${beatId}-lead`, title: HEADLINES[beatId] ?? `Fixture report for ${beatId}`,
    source: "Fixture Wire", url: originalURL(beatId), published_at: PUBLISHED_AT, first_indexed_at: COLLECTED_AT,
  };
  const other = { ...lead, id: `fixture-${beatId}-related`, title: "Fixture follow-up: a separate publisher describes the announcement", source: "Fixture Journal", url: relatedURL(beatId) };
  return {
    stories: empty ? [] : [{ id: `fixture-story-${beatId}`, lead_article: lead, source_count: 2, reports: [lead, other] }],
    coverage_truncated: false, stories_scanned: empty ? 0 : 2,
    freshness: { status: "fresh", last_success_at: COLLECTED_AT },
  };
}

function discovery(beatId: string, empty: boolean): DiscoveryFeed {
  const asset = fixtureAssets.find(item => item.beat_id === beatId) ?? NVDA;
  const title = `Fixture recorded development: ${asset.label} publishes an update`;
  return {
    generated_at: AT, status: "ready",
    coverage: { catalog_total: 2116, fresh_news_feeds: 2010, official_issuer_total: 4, fresh_official_issuers: 4, scanned_at: AT, truncated: false },
    events: empty ? [] : [{
      id: `fixture-discovery-${asset.beat_id}`, kind: "operations", label: "Operations", title, assets: [asset],
      first_recorded_at: COLLECTED_AT, last_recorded_at: COLLECTED_AT,
      evidence: [{ type: "press", source: "Fixture Wire", url: originalURL(asset.beat_id), title, published_at: PUBLISHED_AT, indexed_at: COLLECTED_AT, recorded_at: COLLECTED_AT }],
      next_check: "Compare the original report with the next issuer update; proximity to a price move does not establish causation.",
    }],
  };
}

/** TEST ONLY: deterministic model responses, never sent to a live provider. */
function assetEngineFixture(beatId: string, evaluated: boolean): AssetEngineResponse {
  const asset = fixtureAssets.find(item => item.beat_id === beatId) ?? fixtureAssets[1]!;
  const headlines = ["Cupertino's iPhone maker launches a new product", "Apple orchard expands its fruit harvest", "Apple appears in a promotional ticker list"].map((title, index) => ({
    id: String(30 - index), title: asset.asset === "crypto" ? `${asset.label} fixture title ${index + 1}` : asset.ticker === "AAPL" ? title : `${asset.label} fixture title ${index + 1}`,
    source: "Fixture Wire", url: `https://example.com/fixture-semantic-${index}`, published_at: PUBLISHED_AT, first_indexed_at: COLLECTED_AT,
  }));
  const probabilities = [[.98, .9], [.01, .01], [.8, .6]] as const;
  return { version: "typesafe-asset-v1", status: evaluated ? "evaluated" : "not_evaluated", asset, generated_at: AT,
    thresholds: { identity: .85, relevance: .7, review: .5 },
    feed: { status: "fresh", last_success_at: COLLECTED_AT, window_hours: 24, records_read: 3, has_more: false, next_before_id: null },
    market: { provider: asset.asset === "crypto" ? "coingecko" : "alpaca", instrument: asset.asset === "crypto" ? "bitcoin" : asset.ticker,
      status: "fresh", price_usd: asset.asset === "crypto" ? 63456.78 : 237.81, observed_at: AT, source_url: "https://example.com/fixture-market" },
    headlines, judgments: evaluated ? headlines.map((headline, index) => ({ ...headline, identity_probability: probabilities[index]![0], relevance_probability: probabilities[index]![1], route: index === 0 ? "accepted" : index === 1 ? "excluded" : "review" })) : [],
    model: evaluated ? "jev-test-fixture" : null, request_id: evaluated ? "fixture-request" : null,
    request_hash: evaluated ? "fixture-hash" : null, usage: evaluated ? { input_tokens: 123, output_tokens: 12 } : null,
    cached: false, message: null, limitations: ["Synthetic offline fixture; no model or provider was contacted."],
  };
}

export const test = base.extend<{ scenario: Scenario; api: ApiHarness }>({
  scenario: [{}, { option: true }],
  api: [async ({ context, page, scenario }, use, testInfo) => {
    const api: ApiHarness = { evaluations: 0, reads: [], blockedWrites: [], unexpectedReads: [] };
    const theme = testInfo.project.use.colorScheme === "light" ? "light" : "dark";
    await context.addInitScript(initialTheme => {
      // Seed a new context, but never overwrite a user toggle on reload/navigation.
      if (!localStorage.getItem("rarebird-theme")) localStorage.setItem("rarebird-theme", initialTheme);
    }, theme);
    // Freeze Date, not timers: freshness stays deterministic, polling/keyboard still work.
    await page.clock.setFixedTime(new Date(AT));
    await context.route("**/*", async (route: Route) => {
      const request = route.request();
      const url = new URL(request.url());
      // Treat cached anonymous transport as the same canonical read; never forward it to a real DB.
      const path = url.pathname.replace(/^\/api\/public\/snapshots\//, "/api/v2/");
      const isApi = /(?:^|\/)(?:api|v2|mcp)(?:\/|$)/.test(path);
      const analytics = /\/(?:_vercel|_next\/webpack-hmr)(?:\/|$)/.test(path);
      const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
      if (isApi && request.method() === "OPTIONS") {
        await route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, HEAD, OPTIONS" } });
        return;
      }
      // This explicit engine POST is intercepted locally; it can never reach a provider.
      if (path === "/api/v2/asset-engine" && request.method() === "POST") {
        api.evaluations++;
        if (scenario.engine === "unavailable") { await json({ error: { code: "fixture_unavailable", message: "Fixture TypeSafe is unavailable; no negative match is inferred." } }, 503); return; }
        await json(assetEngineFixture(request.postDataJSON().beat_id, true)); return;
      }
      // Never forward a POST, notification, collection control, model request or worker call.
      if (!["GET", "HEAD", "OPTIONS"].includes(request.method())) {
        if (!analytics) api.blockedWrites.push(`${request.method()} ${path}`);
        await route.fulfill({ status: analytics ? 204 : 405, body: "" });
        return;
      }
      if (!isApi) {
        // Fonts/scripts are local. Do not fetch external providers or fixture article URLs.
        if (url.origin !== new URL(testInfo.project.use.baseURL as string).origin) { await route.abort("blockedbyclient"); return; }
        await route.continue();
        return;
      }
      api.reads.push({ path, search: url.search });
      if (path === "/api/markets") {
        const base = polymarketSnapshot();
        if (url.searchParams.get("include") === "hyperliquid") await json({ ...base, hyperliquid: hyperliquidFixture(),
          polymarket: { status: "ready", source: base.source, generated_at: base.generated_at, notes: [] },
          sources: { polymarket: { status: "ready", generated_at: base.generated_at, notes: [] },
            hyperliquid: { status: "ready", generated_at: AT, notes: [] } } });
        else await json(base);
      } else if (path === "/api/v2/attention") {
        await json(attentionFixture((url.searchParams.get("asset") ?? scenario.attentionAsset) === "crypto" ? "crypto" : "equity"));
      } else if (path === "/api/v2/spotlight") {
        await json(spotlightFixture(url.searchParams.get("asset") === "crypto" ? "crypto" : "equity"));
      } else if (path === "/api/v2/events") {
        if (scenario.events === "http_error") { await json({ error: "TEST_ONLY_event_read_failed" }, 503); return; }
        await json(eventFixture(scenario.events, url.searchParams.get("beat_id") ?? "", url.searchParams.get("before") ?? ""));
      } else if (path === "/api/v2/typesafe-data") {
        await json({ status: "ready", generated_at: AT, records: [], pagination: { has_more: false, next_before: null }, limitations: [] });
      } else if (path === "/api/v2/asset-engine") {
        await json({ configured: true, version: "typesafe-asset-v1" });
      } else if (path === "/api/v2/asset-engine/feed") {
        if (scenario.reporting === "unavailable") { await json({ error: "fixture_reporting_unavailable" }, 503); return; }
        const data = assetEngineFixture(url.searchParams.get("beat_id") ?? "", false);
        if (scenario.reporting === "empty") data.headlines = [];
        await json(data);
      } else if (path.endsWith("/v2/catalysts")) {
        await json({ status: "unavailable", generated_at: AT, coverage: [], items: [], method: "test-only" });
      } else if (path.endsWith("/v2/stock-quotes")) {
        if (scenario.stockQuotes === "unavailable") { await json({ error: "fixture_stock_quotes_unavailable" }, 503); return; }
        const data = stockQuotes(scenario.stockQuotes);
        const selected = new Set((url.searchParams.get("beats") ?? "").split(","));
        await json({ ...data, quotes: Object.fromEntries(Object.entries(data.quotes).filter(([id]) => selected.has(id))), prices: Object.fromEntries(Object.entries(data.prices ?? {}).filter(([id]) => selected.has(id))) });
      } else if (path.endsWith("/v2/stock-screener")) {
        await json(screener());
      } else if (path.endsWith("/v2/markets")) {
        await json(scenario.crypto === "unavailable" ? { error: "fixture_markets_unavailable" } : cryptoMarkets(scenario), scenario.crypto === "unavailable" ? 503 : 200);
      } else if (path.endsWith("/v2/topics")) {
        const term = (url.searchParams.get("q") ?? "").toLowerCase();
        await json({ topics: fixtureAssets.filter(asset => `${asset.ticker} ${asset.label}`.toLowerCase().includes(term)) });
      } else if (path.endsWith("/v2/stories")) {
        await json(scenario.reporting === "unavailable" ? { error: "fixture_reporting_unavailable" } : reporting(url.searchParams.get("beat_id") ?? "", scenario.reporting === "empty"), scenario.reporting === "unavailable" ? 503 : 200);
      } else if (path.endsWith("/v2/discovery")) {
        const beatId = url.searchParams.get("beat_id") ?? (url.searchParams.get("asset") === "crypto" ? BTC.beat_id : NVDA.beat_id);
        await json(scenario.discovery === "unavailable" ? { error: "fixture_discovery_unavailable" } : discovery(beatId, scenario.discovery === "empty"), scenario.discovery === "unavailable" ? 503 : 200);
      } else if (path === "/api/status") {
        await json({ error: "fixture_status_unavailable", message: "Test fixture: recorded monitoring is unavailable, not operational." }, 503);
      } else {
        // An unknown GET must never fall through to a live worker/provider.
        api.unexpectedReads.push(`${path}${url.search}`);
        await json({ error: "unmocked_read", message: "Add an explicit safe GET fixture before testing this consumer." }, 503);
      }
    });
    // The product deliberately pauses price reads in hidden tabs; start as a real active view.
    await page.bringToFront();
    await expect.poll(() => page.evaluate(() => document.visibilityState), {
      message: "Browser scenarios begin in a visible document",
    }).toBe("visible");
    await use(api);
    if (testInfo.status !== testInfo.expectedStatus) {
      const state = await page.evaluate(() => ({
        visibility: document.visibilityState, focused: document.hasFocus(), theme: document.documentElement.dataset.theme,
        activeElement: document.activeElement?.outerHTML.slice(0, 500),
        coverage: document.querySelector(".mt-health")?.textContent,
        rows: Array.from(document.querySelectorAll(".mt-market-row")).slice(0, 6).map(row => row.textContent),
      })).catch(() => ({ unavailable: true }));
      await testInfo.attach("rendered-ui-state", { body: JSON.stringify({ ...state, reads: api.reads }, null, 2), contentType: "application/json" });
    }
    expect(api.blockedWrites, "No implicit mutations, paid research/predictions, collection controls or notifications").toEqual([]);
    expect(api.unexpectedReads, "Every API read must be explicitly fixture-backed; nothing falls through to a live backend").toEqual([]);
  }, { auto: true }],
});

export { expect };

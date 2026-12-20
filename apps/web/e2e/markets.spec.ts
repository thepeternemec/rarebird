import { attentionFixture } from "./attention-fixtures";
import { test, expect, NVDA, AAPL, BTC, ETH, PRICE_HISTORY, cryptoMarkets, AT } from "./fixtures";
import { expectNoHorizontalOverflow, expectReadable, expectProviderSeries } from "./assertions";

for (const kind of ["crypto","equity"] as const) test(`developing ${kind} report can lead movers before a measurable change`, async ({page, api}) => {
  const data = attentionFixture(kind), lead = data.ranking[0]!, report = lead.news[0]!;
  const path = kind === "crypto" ? "/app/crypto" : "/app/stocks";
  lead.market = null;
  report.title = kind === "crypto" ? "Bitcoin ETF filing enters final review" : "NVIDIA revises full-year guidance";
  lead.development = { phase: "developing", report_id: report.report_id, published_at: report.published_at,
    priority: 64, next_check: "Read the filing.", prior_report_id: null, valid_until: data.valid_until,
    sample_watch: { beat_id: lead.beat_id, source: kind === "crypto" ? "coingecko" : "alpaca_iex",
      observations: ["2026-11-30T14:50:00.000Z", data.generated_at], range_percent: 0, valid_until: data.valid_until } };
  let reads = 0;
  await page.route("**/api/{v2,public/snapshots}/attention?**", route => { reads++; return route.fulfill({ json: data }); });
  await page.goto(path);
  const leadBox = page.getByRole("complementary", {name: "Developing news"});
  await expect(leadBox).toBeInViewport();
  await expect(leadBox).toContainText("2 prices within 0.5% · Odds unverified");
  await expect(leadBox.getByRole("link", {name: report.title})).toHaveAttribute("href", path + "?beat=" + lead.beat_id + "#asset-window");
  await expect(leadBox.getByRole("link", {name: report.source})).toHaveAttribute("href", report.url);
  await expectNoHorizontalOverflow(page);
  expect(reads).toBe(1);
  expect(api.evaluations).toBe(0);
});

test("one stock window combines the selected quote, measurements, reporting and metadata", async ({ page, api }) => {
  await page.goto(`/app/stocks?beat=${AAPL.beat_id}`);
  await expect(page.getByRole("heading", { level: 1, name: "Apple", exact: true })).toBeVisible();
  await expect(page.locator(".tw-main-price")).toContainText("$237.81");
  await expect(page.locator(".tw-main-price")).toContainText("-1.25%");
  await expect(page.locator(".tw-asset-heading")).toContainText("Last trade");
  await expect(page.locator(".tw-market-stats")).toContainText("Bid / ask");
  await expect(page.locator(".tw-news")).toContainText("Cupertino's iPhone maker launches a new product");
  await expect(page.locator(".tw-inspector")).toContainText("97.3%");
  await expect(page.locator(".tw-inspector")).toContainText("TEST-ONLY-mapping-request");
  await expect(page.locator(".tw-main-price")).toBeHidden();
  await page.locator(".mv-quote summary").click();
  await expectReadable(page.locator(".tw-main-price > strong"));
  if (page.viewportSize()!.width > 1000) {
    await page.locator(".tw-metadata").scrollIntoViewIfNeeded();
    await expect(page.locator(".tw-metadata")).toBeVisible();
  }
  expect(api.evaluations).toBe(0);
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: test.info().outputPath("trader-window-preview.png"), fullPage: true });
  if (page.viewportSize()!.width > 1000) {
    await page.setViewportSize({ width: 1440, height: 800 });
    const geometry = await page.locator(".tw-metadata").boundingBox();
    const panel = await page.locator(".tw-inspector").boundingBox();
    expect(geometry!.y + geometry!.height).toBeLessThanOrEqual(panel!.y + panel!.height - 8);
    await page.screenshot({ path: test.info().outputPath("trader-window-compact-desktop.png"), fullPage: true });
  }
});
test("keyboard search changes every data pane to the exact selected asset", async ({ page, api }) => {
  await page.goto("/app/stocks");
  const search = page.getByRole("combobox", { name: "Search ticker or company", exact: true });
  await search.fill("NVDA"); await expect(page.getByRole("option", { name: /NVIDIA/ })).toBeVisible();
  await search.press("ArrowDown"); await search.press("Enter");
  await expect(page).toHaveURL(new RegExp(`beat=${NVDA.beat_id}`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("NVIDIA");
  await expect(page.locator(".tw-main-price")).toContainText("$184.32");
  await expect(page.locator(".tw-news")).toContainText("NVIDIA fixture title 1");
  await expect(page.locator(".tw-inspector")).not.toContainText("97.3%");
  await expect(page.locator(".tw-inspector")).toContainText("Not scored");
  expect(api.reads.filter(row => row.path.endsWith("asset-engine/feed")).some(row => new URLSearchParams(row.search).get("beat_id") === NVDA.beat_id)).toBe(true);
  expect(api.evaluations).toBe(0);
  await expectNoHorizontalOverflow(page);
});
test("watchlist stars and saved filter survive reload without server mutations", async ({ page }) => {
  await page.goto("/app/stocks");
  const list = page.getByRole("complementary", { name: "Stock watchlist", exact: true });
  if(page.viewportSize()!.width<=760) await page.getByRole("button",{name:/^Assets/}).click();
  await list.getByRole("button", { name: "Save NVDA", exact: true }).click();
  await expect(list.getByRole("button", { name: "Unsave NVDA", exact: true })).toHaveAttribute("aria-pressed", "true");
  await list.getByRole("button", { name: "Saved", exact: true }).click();
  await expect(list.getByRole("link", { name: /NVDA/ })).toHaveCount(1);
  await expect(list.getByRole("link", { name: /AAPL/ })).toHaveCount(0);
  await page.reload();
  await page.getByRole("button", { name: "Watchlist", exact: true }).click();
  await expect(list.getByRole("button", { name: "Saved", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(list.getByRole("link", { name: /AAPL/ })).toHaveCount(0);
  await expect(list.getByRole("button", { name: "Unsave NVDA", exact: true })).toHaveAttribute("aria-pressed", "true");
});
test("crypto identity, supplied price history and reporting share the same window", async ({ page, api }) => {
  await page.goto("/app/crypto?coin=bitcoin");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Bitcoin");
  await expect(page.locator(".tw-main-price")).toContainText("$63,456.78");
  await expect(page.locator(".tw-main-price")).toContainText("+2.34%");
  await page.locator(".mv-quote summary").click();
  const chart = page.getByRole("img", { name: "Bitcoin recorded seven-day prices", exact: true });
  if (await chart.isVisible()) await expectProviderSeries(chart, PRICE_HISTORY);
  await expect(page.locator(".tw-market-stats")).toContainText("Market cap");
  await expect(page.locator(".tw-news")).toContainText("Bitcoin fixture title 1");
  expect(api.reads.some(row => row.path.endsWith("/events") && new URLSearchParams(row.search).get("beat_id") === BTC.beat_id)).toBe(true);
  expect(api.evaluations).toBe(0);
  await expectNoHorizontalOverflow(page);
});
test("catalog price selection beyond rank fifty uses the mapped ID despite provider name drift", async ({ page }) => {
  const snapshot = cryptoMarkets();
  const template = snapshot.data.assets[0]!;
  snapshot.data = {
    coverage: "catalog",
    catalog_coverage: { total: 502, mapped: 468, returned: 1, quoted: 1, unmapped: ["b_2793e0832d69"], missing: [BTC.beat_id], unavailable: [] },
    assets: [{ ...template, id: "zilliqa", beat_id: "b_881779654f6c", name: "Provider renamed coin", symbol: "NEW", rank: 501, price_usd: 0.123, sparkline_7d: [], change_1h: null, change_7d: null }],
  };
  await page.route(/\/(?:v2\/markets|public\/snapshots\/markets)(?:\?|$)/, route => route.fulfill({ json: snapshot }));
  await page.goto("/app/crypto?beat=b_881779654f6c");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Zilliqa");
  await expect(page.locator(".tw-main-price")).toContainText("$0.123");
  await expect(page.locator(".tw-market-stats")).toContainText("1 of 502 catalog assets priced");
  await expect(page.locator(".tw-market-stats")).toContainText("1 unmapped");
  await expect(page.locator(".tw-price-history svg")).toHaveCount(0);
});

test("matching ticker and name cannot price an unmapped catalog beat or a different provider ID", async ({ page }) => {
  const snapshot = cryptoMarkets();
  snapshot.data.assets = [{ ...snapshot.data.assets[0]!, id: "another-bitcoin" }];
  await page.route(/\/(?:v2\/markets|public\/snapshots\/markets)(?:\?|$)/, route => route.fulfill({ json: snapshot }));
  await page.goto(`/app/crypto?beat=${BTC.beat_id}`);
  await expect(page.locator(".tw-main-price > strong")).toHaveText("—");
  await page.goto("/app/crypto?beat=b_2793e0832d69");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Dash");
  await expect(page.locator(".tw-main-price > strong")).toHaveText("—");
  await expect(page.locator(".tw-main-price")).toContainText("No verified price identity");
});

test("a nearly expired shared basket refreshes at its original deadline, not two minutes later", async ({ page }) => {
  let reads = 0;
  await page.route(/\/(?:v2\/markets|public\/snapshots\/markets)(?:\?|$)/, route => {
    const snapshot = cryptoMarkets(); reads++; snapshot.ttl_seconds = 120;
    snapshot.fetched_at = new Date(Date.parse(AT) + (reads === 1 ? -115000 : 6000)).toISOString();
    snapshot.data.assets[0]!.price_usd = reads === 1 ? 63456.78 : 64000;
    return route.fulfill({ json: snapshot });
  });
  await page.goto("/app/crypto?coin=bitcoin");
  await expect(page.locator(".tw-main-price")).toContainText("$63,456.78");
  expect(reads).toBe(1);
  await page.clock.setFixedTime(new Date(Date.parse(AT) + 6000));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.locator(".tw-main-price")).toContainText("$64,000");
  expect(reads).toBe(2);
  await expect(page.locator(".tw-main-price")).not.toContainText("Stale");
});

test("a failed refresh retains the selected price but explicitly marks it stale", async ({ page }) => {
  let failed = false;
  await page.route(/\/(?:v2\/markets|public\/snapshots\/markets)(?:\?|$)/, route => route.fulfill(failed ? { status: 503, json: { error: "TEST_ONLY" } } : { json: cryptoMarkets() }));
  await page.goto("/app/crypto?coin=bitcoin");
  await expect(page.locator(".tw-main-price")).toContainText("$63,456.78");
  failed = true;
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(page.locator(".tw-main-price")).toContainText("Last available price · Stale");
  await expect(page.locator(".tw-main-price")).toContainText("$63,456.78");
});

test("future selected observations do not become current prices", async ({ page }) => {
  const snapshot = cryptoMarkets();
  snapshot.data.assets[0]!.observed_at = new Date(Date.parse(AT) + 120000).toISOString();
  await page.route(/\/(?:v2\/markets|public\/snapshots\/markets)(?:\?|$)/, route => route.fulfill({ json: snapshot }));
  await page.goto("/app/crypto?coin=bitcoin");
  await expect(page.locator(".tw-main-price > strong")).toHaveText("—");
  await expect(page.locator(".tw-main-price")).toContainText("Price unavailable");
});

test.describe("source failures", () => {
  test.use({ scenario: { stockQuotes: "unavailable", reporting: "unavailable", events: "unavailable" } });
  test("outages never turn into invented prices or empty success", async ({ page }) => {
    await page.goto(`/app/stocks?beat=${NVDA.beat_id}`);
    await expect(page.locator(".tw-main-price > strong")).toHaveText("—");
    await expect(page.locator(".tw-news")).toContainText("Reporting is temporarily unavailable");
    await expect(page.locator(".tw-inspector")).not.toContainText("0.0%");
    await expectNoHorizontalOverflow(page);
  });
});
test.describe("empty source and midpoint quote", () => {
  test.use({ scenario: { stockQuotes: "midpoint-only", reporting: "empty", events: "empty" } });
  test("an empty reporting window remains distinct from unavailable storage", async ({ page }) => {
    await page.goto(`/app/stocks?beat=${NVDA.beat_id}`);
    await expect(page.locator(".tw-main-price")).toContainText("$184.32");
    await expect(page.locator(".tw-asset-heading")).toContainText("Bid–ask midpoint");
    await expect(page.locator(".tw-main-price")).toContainText("Change unavailable");
    await expect(page.locator(".tw-news")).toContainText("No matching recent reporting");
    await expectNoHorizontalOverflow(page);
  });
});
test.describe("missing history", () => {
  test.use({ scenario: { history: "none" } });
  test("no chart is fabricated when the provider supplies no series", async ({ page }) => {
    await page.goto("/app/crypto?coin=bitcoin");
    await expect(page.locator(".tw-main-price")).toContainText("$63,456.78");
    await expect(page.locator(".tw-price-history svg")).toHaveCount(0);
  });
});

test("coin moves rank all fresh observations before paging and switch direction, horizon and news locally", async ({ page, api }) => {
  const snapshot = cryptoMarkets(), btc = snapshot.data.assets[0]!, eth = snapshot.data.assets[1]!;
  // Put the biggest loser outside the first 50 catalog rows.
  snapshot.data.assets = [btc, ...Array.from({ length: 51 }, (_, i) => ({...btc, id:"fixture-" + i, symbol:"f" + i})),
    {...eth, change_1h:-.0823, change_24h:.029, market_cap_usd:1},
    {...btc, id:"solana", symbol:"sol", change_1h:.99, observed_at:"2026-11-30T12:15:00Z"}];
  let reads = 0;
  await page.route(/\/(?:v2\/markets|public\/snapshots\/markets)(?:\?|$)/, route => {
    reads++;
    return route.fulfill({ json:snapshot });
  });
  await page.goto("/app/crypto");
  const board = page.getByRole("region", {name:"Movement scanner"});
  const list = board.getByRole("listitem");
  await board.getByRole("button", {name:"1h",exact:true}).click();
  await expect(list).toHaveCount(2);
  await expect(list.first()).toContainText("ETH");
  await expect(list.first()).toContainText("-8.23%");
  await expect(list.first()).toContainText("+2.90%");
  await expect(board).not.toContainText("$");
  await expect(page.locator(".tw-main-price")).toHaveCount(0);
  await board.getByRole("button", {name:"Gainers"}).click();
  await expect(list).toHaveCount(1);
  await expect(list.first()).toContainText("BTC");
  await board.getByRole("button", {name:"With news"}).click();
  await expect(list).toHaveCount(1);
  await expect(list.first()).toContainText("TEST ONLY demand update");
  await board.getByRole("button", {name:"Losers"}).click();
  await expect(list.first()).toContainText("ETH");
  await board.getByRole("button", {name:"24h",exact:true}).click();
  await expect(list).toHaveCount(0);
  await board.getByRole("button", {name:"All moves"}).click();
  await expect(list.first()).toContainText("ETH");
  await expectNoHorizontalOverflow(page);
  expect(reads).toBe(1);
  expect(api.reads.filter(r => /asset-engine|events/.test(r.path))).toHaveLength(0);
  await board.getByRole("link",{name:/^ETH /}).click();
  await expect(page).toHaveURL(new RegExp("beat="+ETH.beat_id+"#asset-window$"));
  await expect(page.locator(".mv-focus")).toContainText("-8.23%");
  await expect(page.locator(".tw-main-price")).toBeHidden();
  expect(api.evaluations).toBe(0);
});

test("stock movers keep short changes separate from dated prior-close returns even without a model finding", async ({page,api}) => {
  const data = attentionFixture("equity");
  data.status = "empty";
  data.ranking = [];
  data.movements = [{ beat_id:NVDA.beat_id, ticker:"NVDA", asset:"equity",
    window_start:"2026-11-30T14:48:00.000Z", window_end:AT, expires_at:data.valid_until,
    source:"Alpaca iex", return_percent:-1.73, relative_return_percent:-1.2 }];
  data.session_moves = [
    {beat_id:AAPL.beat_id,ticker:"AAPL",observed_at:AT,return_percent:4.9},
    {beat_id:NVDA.beat_id,ticker:"NVDA",observed_at:AT,return_percent:2.75}
  ];
  await page.route("**/api/{v2,public/snapshots}/attention?**", route => route.fulfill({json:data}));
  await page.goto("/app/stocks");
  const board = page.getByRole("region", {name:"Movement scanner"});
  const first = board.getByRole("listitem").first();
  await expect(first).toContainText("NVDA");
  await expect(first).toContainText("-1.73%");
  await expect(first).toContainText("12m");
  await expect(first).not.toContainText("TypeSafe AI");
  await board.getByRole("button",{name:"vs close", exact:true}).click();
  await expect(first).toContainText("AAPL");
  await expect(first).toContainText("+4.90%");
  await expect(board).toContainText("Nov 30");
  await expectNoHorizontalOverflow(page);
  expect(api.evaluations).toBe(0);
});

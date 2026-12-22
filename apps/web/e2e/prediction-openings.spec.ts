import { attentionFixture } from "./attention-fixtures";
import { AT, ETH, hyperliquidFixture, polymarketSnapshot, expect, test } from "./fixtures";

test.use({ scenario: { attentionAsset: "crypto" } });

test("Market attention leads with TypeSafe findings and includes moves without news", async ({page, api}) => {
  const snapshot = attentionFixture("crypto");
  const stock = attentionFixture("equity").ranking[0]!;
  snapshot.ranking.push({ ...stock, id: "move-alone", news: [], lead_report_id: null, finding: "unexplained_move" });
  let attentionReads = 0, marketReads = 0;
  await page.route("**/api/{v2,public/snapshots}/attention?**", route => {
    attentionReads++;
    return route.fulfill({ json:snapshot });
  });
  await page.route("**/api/markets?include=hyperliquid", route => {
    marketReads++;
    return route.fulfill({ json: { ...polymarketSnapshot(), generated_at: AT, hyperliquid: hyperliquidFixture() } });
  });
  await page.goto("/app");
  const front=page.getByRole("region", {name:"Market attention",exact:true});
  await expect(front.getByRole("heading",{level:1})).toBeInViewport();
  await expect(front).toContainText("News discoveries and market moves, together. Selected with TypeSafe AI.");
  const cards=front.locator(".of-card");
  await expect(cards).toHaveCount(2);
  await expect(cards.first().getByRole("heading")).toBeInViewport();
  const move=cards.filter({hasText:"NVDA"});
  await expect(move).toContainText("Market move");
  const cover = front.locator(".signal-cover");
  const initial = await cover.getByRole("heading").innerText();
  await cover.getByRole("button", { name: "Next signal" }).click();
  await expect(cover.getByRole("heading")).not.toHaveText(initial);
  await cover.getByRole("button", { name: "Previous signal" }).click();
  await expect(cover.getByRole("heading")).toHaveText(initial);
  if (page.viewportSize()!.width <= 760) {
    const swipe = async (x: number, y: number) => cover.evaluate((element, [endX, endY]) => {
      const touch = (clientX: number, clientY: number) => new Touch({identifier: 0, target: element, clientX, clientY});
      element.dispatchEvent(new TouchEvent("touchstart", {bubbles: true, touches: [touch(200, 200)]}));
      element.dispatchEvent(new TouchEvent("touchend", {bubbles: true, changedTouches: [touch(endX!, endY!)]}));
    }, [x, y]);
    await swipe(135, 80);
    await expect(cover.getByRole("heading")).toHaveText(initial);
    await swipe(65, 195);
    await expect(cover.getByRole("heading")).not.toHaveText(initial);
    await cover.getByRole("button", { name: "Previous signal" }).click();
    await page.locator("#desk-search input").click();
    const watchlist = page.locator(".desk-watch-link");
    await expect(watchlist).toBeHidden();
    await page.getByRole("button", {name: "Close search"}).click();
    await expect(watchlist).toBeVisible();
  }
  await move.getByRole("heading").getByRole("button").click();
  const preview = page.getByRole("dialog");
  await expect(preview).toContainText("+1.50%");
  await expect(preview).toContainText("72.5/100");
  await expect(preview).not.toContainText("Novelty");
  await preview.getByRole("button", {name:"Close signal"}).click();
  await expect(cards.filter({hasText:"BTC"})).toContainText("News + move");
  await front.getByRole("button",{name:"Market moves",exact:true}).click();
  await expect(cards).toHaveCount(2);
  await front.getByRole("button",{name:"Latest reports"}).click();
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText("BTC");
  await page.keyboard.press("/");
  const search = page.locator("#desk-search input");
  await expect(search).toBeFocused();
  await search.fill("NVDA");
  await search.press("Enter");
  await expect(preview).toContainText("NVDA");
  await expect(preview).toContainText("+1.50%");
  await page.keyboard.press("Escape");
  expect([attentionReads,marketReads]).toEqual([1,1]);
  expect(api.evaluations).toBe(0);
  expect(api.blockedWrites).toEqual([]);
});

test("Social filters unverified X leads locally and links the original post", async ({ page, api }) => {
  const account = "X @test_only", url = "https://x.com/test_only/status/1234567890";
  const snapshot = attentionFixture("crypto");
  const asset = snapshot.ranking[0]!;
  const report = { ...asset.news[0]!, report_id: "social-lead", title: "Bitcoin ETF enters final review", url,
    source: `${account} · Unverified post`, model: "TEST_ONLY", request_hash: "test", scored_at: AT, product: .8, recency_weight: 1, contribution: .8 };
  snapshot.ranking = attentionFixture("equity").ranking;
  snapshot.news_discoveries = [{ beat_id: asset.beat_id, ticker: asset.ticker, label: asset.label, asset: "crypto", report,
    known_at: AT, expires_at: asset.expires_at, priority: 64, score_kind: "heuristic_evidence_priority_not_probability" }];
  snapshot.coverage.notes = ["Agent Reach · 1 social post checked."];
  let reads = 0;
  await page.route("**/api/{v2,public/snapshots}/attention?**", route => {
    reads++;
    return route.fulfill({ json: snapshot });
  });
  await page.route("**/api/markets?include=hyperliquid", route => route.fulfill({ status: 503, json: {} }));
  await page.goto("/app");
  const front = page.getByRole("region", { name: "Market attention", exact: true });
  const cards = front.locator(".of-card");
  await expect(cards).toHaveCount(2);
  await front.getByRole("button", { name: "Social · 1" }).click();
  await expect(cards).toHaveCount(1);
  const byline = cards.locator(".of-report");
  await expect(byline.getByText("Unverified post", { exact: true })).toBeVisible();
  await expect(byline.getByRole("link", { name: "Check original · " + account })).toHaveAttribute("href", url);
  await expect(byline.locator("time")).toHaveText("14:58 UTC");
  await page.getByRole("button", { name: "News coverage details" }).click();
  await expect(page.locator("#news-health")).toContainText("Agent Reach · 1 social post checked.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(reads).toBe(1);
  expect(api.evaluations).toBe(0);
  expect(api.blockedWrites).toEqual([]);
});

test("one explicit read per current opening, even across a pending close and reopen", async ({ page }) => {
  const requests: unknown[] = [];
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/predictions/open", async route => {
    const body = route.request().postDataJSON();
    requests.push(body);
    await waiting;
    await route.fulfill({ json: {
      candidate: { id: body.id, subject: "BTC", title: "Test market", observedAt: AT,
        expiresAt: new Date(Date.parse(AT) + 30_000).toISOString(), marketValue: "+1.50%" },
      synthesis: "jev_only", generated_at: AT, models: { jev: "TEST_ONLY" },
      jev: { direction: { value: "unclear", label: "Unclear", probabilities: { unclear: 1 } }, strength: { label: "Weak" } },
      jev_only_brief: { stance: "watch", headline: "Fixture evidence brief", watch: ["Check the next update"] },
      evidence: [], quota: { used: 1, limit: 2 }, usage: {}, receipts: { jev_request_hash: "test" },
    } });
  });
  await page.goto("/app");
  const button = page.getByRole("button", { name: /^Open prediction for BTC:/ });
  await expect(button).toBeVisible();
  expect(requests).toHaveLength(0);
  await button.click();
  await expect.poll(() => requests.length).toBe(1);
  await page.keyboard.press("Escape");
  await button.click();
  release();
  const brief = page.getByText("Fixture evidence brief");
  await expect(brief).toBeVisible();
  await page.getByRole("button", { name: "Close opened prediction" }).click();
  await button.click();
  await expect(brief).toBeVisible();
  await page.clock.setFixedTime(new Date(Date.parse(AT) + 31_000));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(button).toBeVisible();
  await page.clock.setFixedTime(new Date(Date.parse(AT) + 61_000));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(button).toHaveCount(0);
  expect(requests).toEqual([{ id: "asset:b_06c91290de1c" }]);
});

test("a failed opening can be retried explicitly and leaves the feed usable", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/predictions/open", async route => {
    calls++;
    await route.fulfill({ status: 503, json: { error: "typesafe_not_configured" } });
  });
  await page.goto("/app");
  const button = page.getByRole("button", { name: /^Open prediction for BTC:/ });
  await button.click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("feed remains available");
  await page.getByRole("button", { name: "Try this opening again" }).click();
  await expect.poll(() => calls).toBe(2);
  await page.keyboard.press("Escape");
  await expect(button).toBeEnabled();
});

test("returning visitors can isolate new developments without triggering analysis", async ({ page, api }) => {
  const snapshot = attentionFixture("equity");
  const asset = attentionFixture("crypto").ranking[0]!, source = asset.news[0]!;
  const report = { ...source, report_id: "new-filing", title: "Test filing opens review of a Bitcoin fund", source: "Fixture Wire",
    model: "TEST_ONLY", request_hash: "test", scored_at: AT, product: .8, recency_weight: 1, contribution: .8 };
  snapshot.news_discoveries = [{ beat_id: asset.beat_id, ticker: asset.ticker, label: asset.label, asset: "crypto", report,
    known_at: AT, expires_at: asset.expires_at, priority: 64, score_kind: "heuristic_evidence_priority_not_probability",
    development: { report_id: report.report_id, published_at: report.published_at, prior_report_id: null, phase: "developing",
      valid_until: new Date(Date.parse(AT) + 30_000).toISOString(), priority: 58,
      next_check: "Check the official filing for a decision, conditions and effective date." } }];
  await page.route("**/api/{v2,public/snapshots}/attention?**", route => route.fulfill({ json: snapshot }));
  await page.addInitScript(previous => {
    if (!localStorage.getItem("rarebird-last-signal-visit-v1")) localStorage.setItem("rarebird-last-signal-visit-v1", previous);
  }, String(Date.parse(AT) - 600_000));
  await page.goto("/app");
  const cards = page.locator(".of-card");
  await expect(cards.first()).toContainText("New since last visit");
  await expect(cards.first()).toContainText(report.title);
  await expect(cards.first().getByRole("heading", { name: report.title })).toBeInViewport();
  await expect(cards.first().getByRole("heading")).toBeVisible();
  await cards.first().getByRole("button", {name:"View signal"}).click();
  await expect(page.getByRole("dialog")).toContainText("Check the official filing");
  await page.keyboard.press("Escape");
  await expect(cards.first().getByRole("link", { name: /Fixture Wire/ })).toHaveAttribute("href", report.url);
  await page.getByRole("button", { name: "Developing · 1" }).click();
  await expect(cards).toHaveCount(1);
  await page.getByRole("search").getByRole("textbox").fill("What's hot in crypto?");
  await page.getByRole("button", { name: "Find & open" }).click();
  await expect(page.locator(".of-ask-matches")).toContainText(report.title);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(cards.first()).toContainText(report.title);
  await expect(cards.first()).not.toContainText("New since last visit");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.clock.setFixedTime(new Date(Date.parse(AT) + 31_000));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByRole("button", { name: "Developing · 1" })).toHaveCount(0);
  await expect(page.getByText(report.title).first()).toBeVisible();
  expect(api.evaluations).toBe(0);
  expect(api.blockedWrites).toEqual([]);
});

test("watching, sharing, and opening a public signal link require no paid read", async ({ page, api }) => {
  await page.goto("/app");
  const card = page.locator(".of-card").filter({ has: page.getByRole("button", { name: "Share BTC signal" }) });
  const title = await card.getByRole("heading").innerText();
  await card.getByRole("button", { name: "Watch BTC signal" }).click();
  await page.getByRole("group", { name: "Filter signals" }).getByRole("button", { name: "Watching · 1" }).click();
  await expect(page.locator(".of-card")).toHaveCount(1);
  await card.getByRole("button", { name: "Share BTC signal" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("textbox", { name: /Your perspective/ }).fill("Check this & compare");
  const url = new URL(await sheet.getByLabel("Public share link").inputValue());
  expect(url.origin).toBe("https://www.rarebird.network");
  expect(url.searchParams.get("signal")).toBe("asset:b_06c91290de1c");
  expect(url.href).not.toContain("Check");
  for (const name of ["Post on X", "Telegram"]) {
    const intent = new URL((await sheet.getByRole("link", { name }).getAttribute("href"))!);
    expect(intent.searchParams.get("url")).toBe(url.href);
    expect(intent.searchParams.get("text")).toContain("Check this & compare");
  }
  const downloading = page.waitForEvent("download");
  await sheet.getByRole("button", { name: "Save card as PNG" }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^rarebird-crypto-.*\.png$/);
  expect(await download.failure()).toBe(null);
  await page.keyboard.press("Escape");
  await page.goto(url.pathname + url.search + url.hash);
  await expect(page.locator(".of-shared")).toContainText("Shared signal");
  await expect(page.locator(".of-card").first().getByRole("heading")).toHaveText(title);
  await expect(card.getByRole("button", { name: "Watch BTC signal" })).toHaveAttribute("aria-pressed", "true");
  url.searchParams.set("report", "expired");
  await page.goto(url.pathname + url.search + url.hash);
  await expect(page.locator(".of-shared")).toContainText("no longer in this snapshot");
  await page.getByRole("button", { name: "View top signals" }).click();
  await expect(page.locator(".of-shared")).toHaveCount(0);
  expect(api.evaluations).toBe(0);
  expect(api.blockedWrites).toEqual([]);
});

test("the market overview switches saved observations, assets and contract links without additional reads", async ({ page, api }) => {
  const market = polymarketSnapshot();
  market.markets[0]!.question = "TEST ONLY: Will Bitcoin hit its target?";
  const h = hyperliquidFixture(), btc = h.perps[0]!;
  const prior = { observed_at: "2026-11-30T14:50:00.000Z", mark_price: 45000, open_interest: 9990 };
  const perps = [{ ...btc, mark_history: [prior] }, { ...btc, beat_id: ETH.beat_id, ticker: "ETH", label: "Ethereum", mark_price: 1530 }];
  let requests = 0;
  await page.route("**/api/markets?include=hyperliquid", route => {
    requests++;
    return route.fulfill({ json: { ...market, generated_at: AT, hyperliquid: { ...h, perps } } });
  });
  await page.goto("/app");
  await expect(page.getByRole("region", { name: "Crypto market overview" })).toHaveCount(0);
  await page.locator("#perps summary").first().click();
  const overview = page.getByRole("region", { name: "Crypto market overview" });
  await expect(overview.getByRole("img", { name: /BTC mark price from .*45,000.*46,020/ })).toBeVisible();
  await expect(overview.getByRole("link", { name: /Polymarket.*Bitcoin/ })).toHaveAttribute("href", /contract=polymarket%3Atest-prediction-1&side=0/);
  const metric = overview.getByRole("button", { name: "Open interest" });
  expect((await metric.boundingBox())!.height).toBeGreaterThanOrEqual(26);
  await metric.click();
  await expect(overview.getByRole("img", { name: /BTC open interest/ })).toBeVisible();
  await overview.getByRole("button", { name: "Next asset" }).click();
  await expect(overview.getByRole("heading", { name: "Ethereum" })).toBeVisible();
  await expect(overview.getByText("Waiting for another observation")).toBeVisible();
  await overview.getByRole("button", { name: "Share ETH perp chart" }).click();
  const dialog = page.getByRole("dialog", { name: "Share ETH perp chart" });
  const url = "https://www.rarebird.network/app?perp=ETH&metric=open_interest";
  await expect(dialog.getByLabel("Public share link")).toHaveValue(url);
  await dialog.getByLabel("Your perspective").fill("Watching ETH & BTC");
  for (const name of ["Post on X", "Telegram"]) {
    const intent = new URL((await dialog.getByRole("link", { name }).getAttribute("href"))!);
    expect(intent.searchParams.get("url")).toBe(url);
    expect(intent.searchParams.get("text")).toContain("Watching ETH & BTC");
  }
  await dialog.getByRole("button", { name: "Close sharing" }).click();
  await page.getByRole("link", { name: "Watchlist", exact: true }).click();
  await expect(page.getByText("Your watchlist is empty.")).toBeVisible();
  await page.getByRole("button", { name: "Explore signals" }).click();
  await expect(overview).toBeVisible();
  await page.keyboard.press("/");
  await expect(page.locator("#desk-search input")).toBeFocused();
  expect(requests).toBe(1);
  expect(api.evaluations).toBe(0);
  expect(api.blockedWrites).toEqual([]);
});

test("a shared perp opens the specified chart without running an analysis", async ({ page, api }) => {
  const h = hyperliquidFixture(), btc = h.perps[0]!;
  const prior = { observed_at: "2026-11-30T14:50:00.000Z", mark_price: 1500, open_interest: 9990 };
  const perps = [btc, { ...btc, beat_id: ETH.beat_id, ticker: "ETH", label: "Ethereum", mark_price: 1530, mark_history: [prior] }];
  await page.route("**/api/markets?include=hyperliquid", route => route.fulfill({
    json: { ...polymarketSnapshot(), generated_at: AT, hyperliquid: { ...h, perps } }
  }));
  await page.goto("/app?perp=ETH&metric=open_interest");
  const overview = page.getByRole("region", { name: "Crypto market overview" });
  await expect(overview.getByRole("img", { name: /ETH open interest/ })).toBeVisible();
  expect(api.evaluations).toBe(0);
  expect(api.blockedWrites).toEqual([]);
});

test("directory links stay aligned after late market cards replace the loading view", async ({ page, api }) => {
  for (const [path, target] of [["/app", "#signals"], ["/", "#prediction-engine"]] as const) {
    let finish!: () => void;
    const gate = new Promise<void>(resolve => { finish = resolve; });
    const requested = page.waitForRequest("**/api/markets?include=hyperliquid");
    await page.route("**/api/markets?include=hyperliquid", async route => {
      await gate;
      await route.fulfill({ json: { ...polymarketSnapshot(), generated_at: AT, hyperliquid: hyperliquidFixture() } });
    }, { times: 1 });
    await page.goto(path + target);
    await requested;
    finish();
    if (path === "/app") await expect(page.locator("#signals")).toHaveAttribute("aria-busy", "false");
    else await expect(page.getByRole("button", { name: "Refresh market feed" })).toBeEnabled();
    const section = page.locator(target);
    const top = path === "/app" ? (await page.locator(".rb-home-header").boundingBox())!.height : 0;
    await expect.poll(async () => {
      const y = (await section.boundingBox())!.y;
      return y >= top && y < 160;
    }).toBe(true);
  }
  expect(api.evaluations).toBe(0);
  expect(api.blockedWrites).toEqual([]);
});

test("one-minute trades and sampled books share one market request", async ({ page, api }) => {
  const venue = hyperliquidFixture(), perp = venue.perps[0]!;
  const perps = [{ ...perp, mark_history: [
    { observed_at: "2026-11-30T14:50:00.000Z", mark_price: 45900, open_interest: 10050 },
  ], minute_closes: { start: Date.parse(AT) - 3_600_000, closes: Array.from({ length: 61 }, (_, i) => 46000 + i) } }];
  let requests = 0;
  await page.route("**/api/markets?include=hyperliquid", route => {
    requests++;
    return route.fulfill({ json: { ...polymarketSnapshot(), generated_at: AT, hyperliquid: { ...venue, perps } } });
  });
  await page.goto("/app");
  const chart = page.getByRole("figure", { name: "BTC market history" });
  const slider = chart.getByRole("slider");
  const mark = chart.getByRole("button", { name: /Perp mark/ });
  await expect(mark).toContainText("$46,020");
  await expect(slider).toHaveAttribute("aria-valuemax", "60");
  await slider.press("ArrowLeft");
  await expect(slider).toHaveAttribute("aria-valuetext", /14:59 UTC.*46,059/);
  await chart.getByRole("button", { name: /Yes mid/ }).click();
  await expect(slider).toHaveAttribute("aria-valuemax", "1");
  await expect(slider.locator("svg")).toHaveCount(0);
  await slider.press("Home");
  await expect(slider).toHaveAttribute("aria-valuetext", /14:50 UTC.*50.1¢/);
  await chart.getByRole("button", { name: /Open interest/ }).click();
  await expect(slider).toHaveAttribute("aria-valuetext", /15:00 UTC.*10,000 BTC/);
  await mark.click();
  await expect(slider).toHaveAttribute("aria-valuetext", /15:00 UTC.*46,060/);
  expect(requests).toBe(1);
  expect(api.evaluations).toBe(0);
  expect(api.blockedWrites).toEqual([]);
});

test("inspect the strike and trace open interest with the initial snapshot and no model read", async ({ page, api }) => {
  const market = polymarketSnapshot(), venue = hyperliquidFixture(), perp = venue.perps[0]!;
  const perps = [{ ...perp, mark_history: [
    { observed_at: "2026-11-30T14:40:00.000Z", mark_price: 46100, open_interest: 10100 },
    { observed_at: "2026-11-30T14:50:00.000Z", mark_price: 45900, open_interest: 10050 },
  ] }];
  let requests = 0;
  await page.route("**/api/markets?include=hyperliquid", route => {
    requests++;
    return route.fulfill({ json: { ...market, generated_at: AT, hyperliquid: { ...venue, perps } } });
  });
  await page.goto("/app");
  await page.locator("#openings[aria-busy=false]").waitFor();
  const pulse = page.getByRole("region", {name:"Market reactions"});
  await expect(pulse).toBeVisible();
  const timeline = pulse.getByRole("slider", {name:"BTC reaction timeline"});
  await expect(timeline.locator("svg")).toHaveCount(0);
  await timeline.focus();
  await timeline.press("ArrowLeft");
  await expect(timeline).toHaveAttribute("aria-valuetext", /14:50 UTC.*45,900/);
  await pulse.getByText("Show the math").click();
  await expect(pulse.locator(".mp-proof")).toContainText("Hyperliquid perp");
  await pulse.getByText("Show the math").click();
  await page.locator(".mp-tools > summary").filter({hasText:"Market tools"}).click();
  const radar = page.getByRole("region", {name:"Market insights"});
  await expect(radar).toContainText("2 side changes in 20 min");
  const plot = radar.getByRole("slider", {name:"BTC observed marks"});
  await plot.focus();
  await plot.press("ArrowLeft");
  await expect(plot).toHaveAttribute("aria-valuetext", /14:50 UTC.*45,900/);
  const position = radar.getByRole("button", {name:"Positioning"});
  if (await position.isVisible()) await position.click();
  await radar.getByRole("link", {name:/BTC/}).click();
  const chart = page.getByRole("img", {name:/BTC open interest/});
  await expect(chart).toBeInViewport();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(requests).toBe(1);
  expect(api.evaluations).toBe(0);
  expect(api.blockedWrites).toEqual([]);
});

for (const kind of ["crypto", "equity"] as const) test(`a new ${kind} report leads without quotes, shows collection health and opens its source without AI`, async ({page,api}) => {
  const snapshot = attentionFixture(kind);
  const asset = snapshot.ranking[0]!, source = asset.news[0]!;
  const report = { ...source, report_id:"new-filing", title:kind === "crypto" ? "Bitcoin ETF enters final review" : "NVIDIA files a new supply agreement", source:"Fixture Wire",
    novelty:.82, materiality:.77, model:"TEST_ONLY",request_hash:"test",scored_at:AT,product:.8,recency_weight:1,contribution:.8 };
  snapshot.ranking = [];
  snapshot.news_discoveries=[{beat_id:asset.beat_id,ticker:asset.ticker,label:asset.label,asset:kind,report,
    known_at:AT,expires_at:asset.expires_at,priority:64,score_kind:"heuristic_evidence_priority_not_probability",
    development:{report_id:report.report_id,published_at:report.published_at,prior_report_id:null,phase:"developing",
      valid_until:new Date(Date.parse(AT)+30_000).toISOString(),priority:58,next_check:"Check the official filing for conditions."}}];
  Object.assign(snapshot.coverage,{news_requests:17,news_succeeded:16,pending_mappings:9,reserved_unscored:1,
    matching_status:"partial",eligible_discoveries:12,truncated:true,notes:["1 of 17 news requests were unavailable (test)."]});
  await page.route("**/api/{v2,public/snapshots}/attention?**",route=>route.fulfill({json:snapshot}));
  await page.route("**/api/markets?include=hyperliquid",route=>route.fulfill({status:503,json:{}}));
  let paid=0;
  page.on("request",r=>{if(r.url().includes("/api/predictions/open")) paid++});
  await page.goto("/app");
  const attention=page.getByRole("region",{name:"Market attention",exact:true});
  await expect(attention.getByRole("heading",{name:report.title})).toBeInViewport();
  await attention.getByRole("button", {name:"View signal"}).click();
  const preview = page.getByRole("dialog");
  await expect(preview).toContainText("Check the official filing");
  await expect(preview.getByRole("group",{name:"TypeSafe AI report scores out of 100"})).toContainText("Novelty82/100");
  await page.keyboard.press("Escape");
  await expect(attention.getByRole("link",{name:/Fixture Wire/})).toHaveAttribute("href",report.url);
  await expect(attention.locator(".mp-chart")).toHaveCount(0);
  await page.getByRole("button",{name:"News coverage details"}).click();
  await expect(page.locator("#news-health")).toContainText("16 of 17");
  await expect(page.locator("#news-health")).toContainText("8 headline and asset matches await scoring");
  await expect(page.locator("#news-health")).toContainText("1 match has no confirmed score");
  await expect(page.locator("#news-health")).toContainText("Showing 1 of 12 qualifying discoveries");
  await expect(page.locator("#news-health")).toContainText(kind === "crypto" ? "Developing crypto · BTC" : "Developing stocks · NVDA");
  await expect(page.locator("#news-health")).toContainText("Price reaction unconfirmed");
  await expect(page.locator("#news-health")).not.toContainText(/Price watch|Price \+ odds/);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(paid).toBe(0);
});

for (const paired of [true, false]) test(`minute-backed news and the coverage summary expire together without another request (${paired ? "paired" : "price watch"})`, async ({ page, api }) => {
  const snapshot = attentionFixture("crypto");
  const asset = snapshot.ranking[0]!, source = asset.news[0]!;
  const report = { ...source, title: "Bitcoin ETF enters final review", model: "TEST_ONLY", request_hash: "test",
    scored_at: AT, product: .8, recency_weight: 1, contribution: .8 };
  snapshot.ranking = [];
  snapshot.news_discoveries = [{ beat_id: asset.beat_id, ticker: asset.ticker, label: asset.label, asset: "crypto", report,
    known_at: AT, expires_at: asset.expires_at, priority: 64, score_kind: "heuristic_evidence_priority_not_probability",
    development: { report_id: report.report_id, published_at: report.published_at, prior_report_id: null, phase: "developing",
      valid_until: snapshot.valid_until, priority: 58, next_check: "Check the filing.",
      pairing: { venues: ["polymarket"], observed_at: AT, valid_until: new Date(Date.parse(AT) + 15_000).toISOString(),
        minute_prices: { source: "hyperliquid_perp", from: report.published_at, through: AT, count: 3, range_percent: .18 } } } }];
  if (paired) {
    snapshot.coverage.notes = ["Early signals · BTC · Sampled price stayed within 0.5% and odds within 2 percentage points around publication."];
  } else {
    const development = snapshot.news_discoveries[0]!.development!;
    const { valid_until, minute_prices } = development.pairing!;
    development.price_watch = { valid_until, minute_prices: minute_prices! };
    delete development.pairing;
  }
  let reads = 0;
  await page.route("**/api/{v2,public/snapshots}/attention?**", route => {
    reads++;
    return route.fulfill({ json: snapshot });
  });
  await page.route("**/api/markets?include=hyperliquid", route => route.fulfill({ status: 503, json: {} }));
  await page.goto("/app");
  const card = page.getByRole("region", { name: "Market attention", exact:true }).locator(".of-card").first();
  await expect(card).toContainText(paired ? "Early signal" : "Price watch");
  await card.getByRole("button", {name:"View signal"}).click();
  const preview = page.getByRole("dialog");
  await preview.getByText("View evidence").click();
  await expect(preview).toContainText("3 one-minute closes");
  await expect(preview).toContainText(paired ? "Polymarket" : "Odds unverified");
  if (!paired) await expect(preview).not.toContainText("No verified price window");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "News coverage details" }).click();
  await expect(page.locator("#news-health")).toContainText(paired ? "Price + odds · BTC" : "Price watch · BTC");
  await expect(page.locator("#news-health")).not.toContainText(/Price reaction unconfirmed|No active pairs/);
  if (!paired) await expect(page.locator("#news-health")).toContainText("Price watch · BTC · Odds unverified");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.clock.setFixedTime(new Date(Date.parse(AT) + 16_000));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await card.getByRole("button", {name:"View signal"}).click();
  await preview.getByText("View evidence").click();
  await expect(preview).toContainText("No verified price window");
  await page.keyboard.press("Escape");
  await expect(card).not.toContainText(/Early signal|Price watch/);
  await expect(page.locator("#news-health")).toContainText("Developing crypto · BTC · Price reaction unconfirmed", { timeout: 1200 });
  await expect(page.locator("#news-health")).not.toContainText("Price + odds · BTC");
  await expect(page.locator("#news-health")).not.toContainText("Price watch · BTC");
  expect(reads).toBe(1);
  expect(api.evaluations).toBe(0);
  expect(api.blockedWrites).toEqual([]);
});

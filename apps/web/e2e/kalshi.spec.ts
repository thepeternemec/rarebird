import { test, expect, AT, polymarketSnapshot } from "./fixtures";
import { expectNoHorizontalOverflow, expectWithinViewportX } from "./assertions";
import type { Page } from "@playwright/test";

function pairedFixture() {
  const snapshot = polymarketSnapshot();
  const valid_until = new Date(Date.parse(AT) + 600000).toISOString();
  const row = { ticker: "KXTEST-26-T25", event_ticker: "KXTEST-26", title: "Test market 1?", yes_sub_title: "Test outcome",
    yes_bid: 43.5, yes_ask: 46, close_time: snapshot.markets[0]!.end_date, observed_at: AT, valid_until,
    href: "https://kalshi.com/markets/kxtest/test/kxtest-26", rules_primary: "The test index must exceed 25.", rules_secondary: "" };
  return { ...snapshot, kalshi: { status: "partial", markets: [row], generated_at: AT, valid_until },
    markets: [{ ...snapshot.markets[0]!, best_bid: .49, best_ask: .51, kalshi_match: row,
      kalshi_rule_note: "The two venues use different cancellation rules." }, ...snapshot.markets.slice(1)] };
}

test("automatic cross-venue board, prices, warning, rules and expiry reuse one market read", async ({ page, api }) => {
  let reads = 0;
  await page.route(/\/api\/markets(?:\?|$)/, route => {
    reads++;
    return route.fulfill({ json: pairedFixture() });
  });
  await page.goto("/app/markets");
  const board = page.getByRole("region", { name: "Kalshi and Polymarket" });
  await expect(board).toBeVisible();
  await expect(board.getByRole("tab", { name: /Matched/ })).toHaveAttribute("aria-selected", "true");
  await expect(board).toContainText("+5 pp");
  const collapse = page.getByRole("button", { name: "Hide comparison" });
  if (await collapse.isVisible()) {
    await collapse.click();
    await expect(board).toHaveCount(0);
    await page.getByRole("button", { name: "Compare feeds" }).click();
    await expect(board).toBeVisible();
  }
  await expect(board).toContainText("Rules differ");
  await expectNoHorizontalOverflow(page);
  await board.getByRole("tab", { name: /Kalshi/ }).click();
  await expect(board.getByRole("link")).toHaveAttribute("href", /kalshi\.com\/markets/);
  await board.getByRole("tab", { name: /Matched/ }).click();
  await board.getByRole("button", { name: /Compare odds for/ }).click();
  const dialog = page.getByRole("dialog", { name: "Compare odds" });
  await expect(dialog.getByLabel("Kalshi Yes price in cents")).toHaveCount(0);
  await expect(dialog).toContainText("different cancellation rules");
  await expect(dialog).toContainText("51¢");
  await expect(dialog).toContainText("46¢");
  await dialog.getByText("Kalshi rules", { exact: true }).click();
  await expect(dialog).toContainText("test index must exceed 25");
  await page.clock.setFixedTime(new Date(Date.parse(AT) + 301000));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(dialog).toContainText("No current pair of quotes");
  await expect(board).not.toContainText("+5 pp");
  expect(reads).toBe(1);
  expect(api.evaluations).toBe(0);
  expect(api.blockedWrites).toEqual([]);
});

const after = (seconds: number) => new Date(Date.parse(AT) + seconds * 1000).toISOString();
function coin(symbol: string, poly_ask: number, kalshi_ask: number, seconds = 0) {
  return {
    symbol, poly_ask, kalshi_ask, poly_bid: poly_ask - 1, kalshi_bid: kalshi_ask - 1, open_time: AT, observed_at: after(seconds),
    close_time: after(900), valid_until: after(seconds + 90),
    kalshi_href: "https://kalshi.com/markets/test/" + symbol,
    poly_href: "https://polymarket.com/event/test-" + symbol,
  };
}

test("crypto snapshots rank signed gaps for one window and expire without a second read", async ({ page, api }) => {
  const snapshot = pairedFixture();
  const eth = coin("ETH", 48, 45.5), sol = coin("SOL", 41, 52);
  const crypto = [eth, sol,
    { ...coin("ZEC", 75, 45), poly_bid: 16 },
    { ...coin("BTC", 90, 2), valid_until: AT },
    { ...coin("XRP", 90, 2), poly_href: "https://polymarket.com.example.org/test" },
    { ...coin("DOGE", 90, 2), close_time: "2026-11-30T16:00:00.000Z" },
    coin("BNB", 100, 2),
  ];
  let reads = 0;
  await page.route(/\/api\/markets(?:\?|$)/, route => {
    reads++;
    return route.fulfill({ json: { ...snapshot, kalshi: { ...snapshot.kalshi, crypto } } });
  });
  await page.goto("/app/markets#crypto-15m");
  const board = page.getByRole("region", { name: "Kalshi and Polymarket" });
  const tab = board.getByRole("tab", { name: "Crypto 15m" });
  await expect(tab).toHaveAttribute("aria-selected", "true");
  await expect(tab).toContainText("3");
  await expect(board).toContainText("Snapshot 15:00:00 UTC");
  await expect(board).toContainText("15:00–15:15 UTC");
  await expect(board).toContainText("can settle differently");
  const groups = board.getByRole("group");
  await expect(groups).toHaveCount(3);
  await expect(groups.first()).toContainText("-11 pp");
  await expect(groups.nth(1)).toContainText("+2.5 pp");
  await expect(groups.last()).toContainText("Books overlap");
  await expect(groups.last()).toContainText("Bid 16¢");
  await expect(groups.first().getByRole("link", { name: /Polymarket.*Up 41¢/ })).toHaveAttribute("href", sol.poly_href);
  await expect(groups.first().getByRole("link", { name: /Kalshi.*Yes 52¢/ })).toHaveAttribute("href", sol.kalshi_href);
  await expectNoHorizontalOverflow(page);
  await expectWithinViewportX(board.getByRole("tab", { name: "Kalshi" }));
  await expectWithinViewportX(groups.first().getByText("-11 pp"));
  await tab.press("ArrowRight");
  expect(new URL(page.url()).hash).toBe("");
  const kalshi = board.getByRole("tab", { name: "Kalshi" });
  await expect(kalshi).toBeFocused();
  await kalshi.press("ArrowLeft");
  expect(new URL(page.url()).hash).toBe("#crypto-15m");
  await expect(tab).toBeFocused();
  await page.clock.setFixedTime(new Date(Date.parse(AT) + 121000));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(board).toContainText("Waiting for quotes");
  await expect(groups).toHaveCount(0);
  expect(reads).toBe(1);
  expect(api.evaluations).toBe(0);
});

test("Crypto 15m advances only the two books, expires failed reads locally and recovers", async ({ page, api }) => {
  await page.clock.install({ time: new Date(AT) });
  const snapshot = pairedFixture();
  let full = 0, polls = 0;
  await page.route(/\/api\/markets(?:\?|$)/, route => {
    full++;
    return route.fulfill({ json: { ...snapshot, kalshi: { ...snapshot.kalshi,
      crypto_minute: true, crypto_generated_at: AT, crypto: [coin("BTC", 51, 49)] } } });
  });
  await page.route("**/api/markets/crypto", route => {
    expect(route.request().method()).toBe("GET");
    polls++;
    if (polls === 2) return route.fulfill({ status: 503, json: { error: "unavailable" } });
    const seconds = polls === 1 ? 62 : 182;
    return route.fulfill({ json: { generated_at: after(seconds), crypto: [
      coin("BTC", 46, 51, seconds), coin("ETH", 49, 56, seconds),
    ] } });
  });
  await page.goto("/app/markets#crypto-15m");
  const board = page.getByRole("region", { name: "Kalshi and Polymarket" });
  await expect(board).toContainText("every minute");
  await expect(board.getByRole("button", { name: "Watch live" })).toHaveCount(0);
  await expect(board).toContainText("+2 pp");
  await page.clock.fastForward(59_000);
  expect(polls).toBe(0);
  await page.clock.fastForward(10_000);
  await expect(board).toContainText("Snapshot 15:01:02 UTC");
  await expect(board.getByRole("group").first()).toContainText("-7 pp");
  await expect(board.getByRole("group").last()).toContainText("-5 pp");
  expect(polls).toBe(1);
  await page.clock.fastForward(60_000);
  await expect.poll(() => polls).toBe(2);
  await expect(board).toContainText("Snapshot 15:01:02 UTC");
  await page.clock.fastForward(24_000);
  await expect(board).toContainText("Waiting for quotes");
  await expect(board.getByRole("group")).toHaveCount(0);
  expect(polls).toBe(2);
  await page.clock.fastForward(36_000);
  await expect(board).toContainText("Snapshot 15:03:02 UTC");
  expect(polls).toBe(3);
  expect(full).toBe(1);
  expect(api.evaluations).toBe(0);
  await expectNoHorizontalOverflow(page);
});

test("Crypto 15m follows the worker's publication second and waits a minute after duplicate books", async ({ page }) => {
  await page.clock.install({ time: new Date(after(48)) });
  const snapshot = pairedFixture();
  let polls = 0;
  await page.route(/\/api\/markets(?:\?|$)/, route => route.fulfill({ json: {
    ...snapshot, kalshi: { ...snapshot.kalshi, crypto_minute: true,
      crypto_generated_at: after(43), crypto: [coin("BTC", 51, 49, 43)] },
  } }));
  await page.route("**/api/markets/crypto", route => {
    const seconds = [103, 103, 223][polls++]!;
    return route.fulfill({ json: { generated_at: after(seconds), crypto: [coin("BTC", 46, 51, seconds)] } });
  });
  await page.goto("/app/markets#crypto-15m");
  const board = page.getByRole("region", { name: "Kalshi and Polymarket" });
  await expect(board).toContainText("Snapshot 15:00:43 UTC");
  await page.clock.fastForward(48_000);
  expect(polls).toBe(0);
  await page.clock.fastForward(13_000);
  await expect(board).toContainText("Snapshot 15:01:43 UTC");
  expect(polls).toBe(1);
  await page.clock.fastForward(60_000);
  await expect.poll(() => polls).toBe(2);
  await page.clock.fastForward(35_000);
  await expect(board).toContainText("Waiting for quotes");
  expect(polls).toBe(2);
  await page.clock.fastForward(26_000);
  await expect(board).toContainText("Snapshot 15:03:43 UTC");
  expect(polls).toBe(3);
});

test("only visible Crypto 15m polls, catches up on return and stops showing odds at close", async ({ page, api }) => {
  await page.clock.install({ time: new Date(AT) });
  const snapshot = pairedFixture();
  let full = 0, polls = 0;
  await page.route(/\/api\/markets(?:\?|$)/, route => {
    full++;
    return route.fulfill({ json: { ...snapshot, kalshi: { ...snapshot.kalshi,
      crypto_minute: true, crypto_generated_at: AT, crypto: [coin("BTC", 51, 49)] } } });
  });
  await page.route("**/api/markets/crypto", route => {
    const seconds = [61, 181, 841][polls++]!;
    return route.fulfill({ json: { generated_at: after(seconds), crypto: [coin("ETH", 40, 50, seconds)] } });
  });
  await page.goto("/app/markets");
  const board = page.getByRole("region", { name: "Kalshi and Polymarket" });
  const tab = board.getByRole("tab", { name: "Crypto 15m" });
  await expect(board.getByRole("tab", { name: "Matched" })).toHaveAttribute("aria-selected", "true");
  await page.clock.fastForward(70_000);
  expect(polls).toBe(0);
  await tab.click();
  await expect(board).toContainText("Snapshot 15:01:01 UTC");
  await board.getByRole("tab", { name: "Kalshi" }).click();
  await page.clock.fastForward(120_000);
  expect(polls).toBe(1);
  await tab.click();
  await expect(board).toContainText("Snapshot 15:03:01 UTC");
  const hide = (hidden: boolean) => page.evaluate(value => {
    Object.defineProperty(document, "hidden", { configurable: true, value });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
  await hide(true);
  await page.clock.fastForward(660_000);
  expect(polls).toBe(2);
  await hide(false);
  await expect(board).toContainText("Snapshot 15:14:01 UTC");
  await expect(tab).toHaveAttribute("aria-selected", "true");
  await page.clock.fastForward(51_000);
  await expect(board).toContainText("Waiting for quotes");
  expect(polls).toBe(3);
  expect(full).toBe(1);
  expect(api.evaluations).toBe(0);
});

type StreamWindow = Window & typeof globalThis & { streams: (EventTarget & { url: string; closed: boolean })[] };
async function liveBoard(page: Page) {
  await page.clock.install({ time: new Date(after(12)) });
  await page.addInitScript(() => {
    const streams: EventTarget[] = [];
    class TestSource extends EventTarget {
      closed = false;
      constructor(readonly url: string) { super(); streams.push(this); }
      close() { this.closed = true; }
    }
    Object.assign(window, { streams, EventSource: TestSource });
  });
  const snapshot = pairedFixture();
  await page.route(/\/api\/markets(?:\?|$)/, route => route.fulfill({ json: {
    ...snapshot, kalshi: { ...snapshot.kalshi, crypto_minute: true, crypto_stream: true,
      crypto_generated_at: AT, crypto: [coin("BTC", 51, 49)] },
  } }));
  await page.route("**/api/markets/crypto", route => route.fulfill({ json: {
    generated_at: after(60), crypto: [coin("BTC", 48, 50, 60)],
  } }));
  await page.goto("/app/markets#crypto-15m");
  const board = page.getByRole("region", { name: "Kalshi and Polymarket" });
  const live = board.getByRole("region", { name: "Live odds" });
  const streams = () => page.evaluate(() => (window as StreamWindow).streams.map(s => s.closed ? "closed" : s.url));
  const emit = (event = "message", options: { polyOnly?: boolean; skew?: number; wrongWindow?: boolean;
    crossed?: boolean; polySampled?: boolean; kalshiSampled?: boolean; noPoly?: boolean } = {}) =>
    page.evaluate(({ event, options, start }) => {
      const at = Date.now(), poly = options.noPoly ? null : { bid: options.crossed ? 57 : 54, ask: 56, at };
      const kalshi = { bid: 45, ask: 47, at: at - (options.skew ?? 0) };
      const data = JSON.stringify({ start: options.wrongWindow ? start - 900_000 : start, at, kalshi: !options.polyOnly,
        polySampled: options.polySampled, kalshiSampled: options.kalshiSampled,
        quotes: ["BTC", "ETH"].map(symbol => ({ symbol, poly, kalshi })) });
      (window as StreamWindow).streams.at(-1)!.dispatchEvent(new MessageEvent(event, { data }));
    }, { event, options, start: Date.parse(AT) });
  await expect(board).toContainText("+2 pp");
  expect(await streams()).toEqual([]);
  await board.getByRole("button", { name: "Watch live" }).click();
  await expect.poll(streams).toEqual(["/api/markets/crypto/live"]);
  return { board, live, streams, emit };
}

test("Watch live shows only same-window verified coins and keeps one-venue odds separate from minute gaps", async ({ page }) => {
  const { board, live, emit } = await liveBoard(page);
  await emit("message", { wrongWindow: true });
  await expect(live).not.toContainText("56¢");
  await emit("message", { polyOnly: true });
  await expect(live).toContainText("Polymarket only");
  await expect(live.getByRole("columnheader")).toHaveText(["Coin", "Up bid", "Up ask"], { timeout: 1000 });
  await expect(live).toContainText("56¢");
  await expect(live).toContainText("54¢");
  await expect(live).not.toContainText(/ETH|47¢| pp/);
  await expect(board.getByRole("group", { name: "BTC 15-minute odds" })).toContainText("+2 pp");
  await emit("message", { skew: 3500 });
  await expect(live).toContainText("47¢");
  await expect(live.getByRole("columnheader")).toHaveText(["Coin", "Up", "Yes", "Gap"]);
  await expect(live).not.toContainText(" pp");
  await emit("message", { crossed: true });
  await expect(live).not.toContainText(/56¢| pp/);
  await emit();
  await expect(live).toContainText("+9 pp");
  await expectNoHorizontalOverflow(page);
  await page.clock.fastForward(5_100);
  await expect(live).not.toContainText(/56¢|47¢| pp/);
  await page.clock.fastForward(52_000);
  await expect(board.getByRole("group", { name: "BTC 15-minute odds" })).toContainText("-2 pp");
});

test("Watch live identifies sampled venues and withholds gaps without two fresh quotes", async ({ page }) => {
  const { live, emit } = await liveBoard(page);
  const status = live.getByRole("status");
  await emit("message", { kalshiSampled: true, skew: 3000 });
  await expect(status).toContainText("Kalshi sampled every 5 seconds");
  await expect(status).toContainText("Settlement rules differ");
  await expect(live).toContainText("+9 pp");
  await emit("message", { polySampled: true, skew: 5000 });
  await expect(status).toContainText("Polymarket sampled every 5 seconds");
  await expect(live).not.toContainText(/47¢| pp/);
  await emit("message", { polySampled: true, kalshiSampled: true });
  await expect(status).toContainText("Both venues sampled every 5 seconds");
  await expect(live).toContainText("+9 pp");
  await emit("message", { noPoly: true, kalshiSampled: true });
  await expect(status).toContainText("Kalshi only");
  await expect(live).toContainText("47¢");
  await expect(live).not.toContainText(/56¢| pp/);
  await page.clock.fastForward(5000);
  await expect(status).toContainText("Waiting for fresh quotes");
  await expect(live.getByRole("rowheader", { name: "BTC" })).toBeVisible();
  await expect(live.getByRole("cell")).toHaveText(["—", "—", "—"]);
  await expect(live).not.toContainText(/47¢|56¢| pp/);
});

test("empty frames never report Polymarket only or reset the reconnect backoff", async ({ page }) => {
  const { live, streams, emit } = await liveBoard(page);
  for (const delay of [2100, 4100, 8100, 16100]) {
    await emit("message", { polyOnly: true, noPoly: true });
    await expect(live.getByRole("status")).toContainText("Waiting for fresh quotes");
    await emit("error");
    await page.clock.fastForward(delay);
    await expect.poll(async () => (await streams()).at(-1)).toBe("/api/markets/crypto/live");
  }
  await emit("message", { polyOnly: true, noPoly: true });
  await emit("error");
  await expect(live.getByRole("status")).toContainText("Live odds unavailable");
  await page.clock.fastForward(20_000);
  expect(await streams()).toEqual(Array(5).fill("closed"));
});

test("Watch live closes on hide, pause or tab switch and backs off on errors", async ({ page }) => {
  const { board, live, streams, emit } = await liveBoard(page);
  const hide = (hidden: boolean) => page.evaluate(value => {
    Object.defineProperty(document, "hidden", { configurable: true, value });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
  await emit();
  await expect(live).toContainText("+9 pp");
  await hide(true);
  expect(await streams()).toEqual(["closed"]);
  await hide(false);
  const url = "/api/markets/crypto/live";
  await expect.poll(streams).toEqual(["closed", url]);
  await expect(live).not.toContainText("+9 pp");
  await emit("rotate");
  await expect.poll(streams).toEqual(["closed", "closed", url]);
  await emit("error");
  await expect(live).toContainText(/reconnect/i);
  expect(await streams()).toEqual(["closed", "closed", "closed"]);
  await page.clock.fastForward(3_000);
  await expect.poll(streams).toEqual(["closed", "closed", "closed", url]);
  await board.getByRole("button", { name: "Stop live" }).click();
  await expect.poll(streams).toEqual(Array(4).fill("closed"));
  await board.getByRole("button", { name: "Watch live" }).click();
  await board.getByRole("tab", { name: "Kalshi" }).click();
  await expect.poll(streams).toEqual(Array(5).fill("closed"));
});

test("Kalshi book remains visible during a Polymarket outage", async ({ page, api }) => {
  await page.route(/\/api\/markets(?:\?|$)/, route => route.fulfill({ json: {
    ...pairedFixture(), markets: [], polymarket: { status: "unavailable" },
  } }));
  await page.goto("/app/markets");
  const board = page.getByRole("region", { name: "Kalshi and Polymarket" });
  await expect(board.getByRole("tab", { name: /Kalshi/ })).toHaveAttribute("aria-selected", "true");
  await expect(board).toContainText("46¢");
  await expect(board).not.toContainText("+5 pp");
  expect(api.evaluations).toBe(0);
});

test("market topics reflect each view and filter saved quotes without new reads", async ({ page, api }) => {
  const snapshot = pairedFixture();
  const events = ["KXFEDDECISION-27JAN", "KXNBA-27", "KXPRESNOMD-28", "KXPRESNOMR-28", "KXNBA-27", "KXBTCD-27JAN"];
  const rows = events.map((event_ticker, index) => ({
    ...snapshot.kalshi.markets[0]!, ticker: event_ticker + "-" + index, event_ticker, title: "Test quote " + index,
  }));
  const markets = rows.slice(0, -1).map((kalshi_match, index) => ({
    ...snapshot.markets[0]!, id: "pair-" + index, slug: "fixture-" + index, question: "Test outcome " + index + "?", kalshi_match,
  }));
  let reads = 0;
  await page.route(/\/api\/markets(?:\?|$)/, route => {
    reads++;
    return route.fulfill({ json: { ...snapshot, markets, kalshi: { ...snapshot.kalshi, markets: rows } } });
  });
  await page.goto("/app/markets");
  const board = page.getByRole("region", { name: "Kalshi and Polymarket" });
  const topics = board.getByRole("combobox", { name: "Market topic" });
  await expect(topics.locator("option")).toHaveText([
    "All topics (5)", "Fed decisions (1)", "NBA champion (2)", "Democratic nominee (1)", "Republican nominee (1)",
  ]);
  await board.getByRole("button", { name: "Show more" }).click();
  await topics.selectOption("NBA champion");
  const buttons = board.getByRole("button", { name: /Compare odds for/ });
  await expect(buttons).toHaveCount(2);
  await expect(buttons.first()).toContainText("Test outcome 1?");
  await expect(buttons.last()).toContainText("Test outcome 4?");
  await expect(buttons.last()).toContainText("Rules differ");
  await topics.selectOption("Republican nominee");
  await expect(buttons).toHaveCount(1);
  await expect(buttons).toContainText("Test outcome 3?");
  await expectNoHorizontalOverflow(page);
  await topics.selectOption("");
  await expect(buttons).toHaveCount(4);
  await board.getByRole("tab", { name: /Kalshi/ }).click();
  await topics.selectOption("Bitcoin");
  await expect(board.getByRole("link")).toHaveCount(1);
  await expect(board.getByRole("link")).toContainText("Test quote 5");
  await board.getByRole("tab", { name: /Matched/ }).click();
  await expect(topics).toHaveValue("");
  await expect(topics.locator("option")).toHaveCount(5);
  expect(reads).toBe(1);
  expect(api.evaluations).toBe(0);
});

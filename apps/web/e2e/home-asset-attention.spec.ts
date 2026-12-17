import { test, expect, AT, NVDA, BTC } from "./fixtures";
import { attentionFixture } from "./attention-fixtures";
import { expectNoHorizontalOverflow, expectWithinViewportX } from "./assertions";

const feeds = [
  { asset: "equity", name: "Stock attention", refresh: "Refresh stock attention", route: "/app/stocks", identity: NVDA },
  { asset: "crypto", name: "Crypto attention", refresh: "Refresh crypto attention", route: "/app/crypto", identity: BTC },
] as const;
const attentionReads = (reads: Array<{ path: string; search: string }>, asset: string) =>
  reads.filter(read => read.path === "/api/v2/attention" && new URLSearchParams(read.search).get("asset") === asset);

test("landing keeps stock and crypto saved assessments distinct, with actual scores, bounded moves and exact sources", async ({ page, api }) => {
  await page.goto("/");
  await expect(page.locator("#asset-attention")).toContainText("Stocks and crypto in focus.");
  for (const feed of feeds) {
    const panel = page.getByRole("region", { name: feed.name, exact: true });
    await expect(panel).toHaveAttribute("data-state", "ready");
    await expect(panel).toHaveAttribute("data-asset", feed.asset);
    await expect(panel.getByRole("heading", { name: feed.name, level: 3, exact: true })).toBeVisible();
    const card = panel.locator(".home-attention-card");
    await expect(card).toHaveCount(1);
    await expect(card).toContainText(feed.identity.ticker);
    await expect(card).toContainText(feed.identity.label);
    await expect(card).toContainText("72.5");
    await expect(card).toContainText("+1.50%");
    await expect(card).toContainText(/5\s*(?:min|minute)/i);
    await expect(card).not.toContainText(/\$1\.50|24\s*(?:h|hour)|72\.5%/i);
    await expect(panel).toContainText(/partial/i);
    await expect(card.locator(`a[href="${feed.route}?beat=${encodeURIComponent(feed.identity.beat_id)}#asset-window"]`).first()).toBeVisible();
    const report = card.locator('a[href="https://example.test/report"]');
    await expect(report).toHaveCount(1);
    await expect(report).toHaveAttribute("target", "_blank");
    await expect(report).toHaveAttribute("rel", /noreferrer/);
    await expect(card).toContainText("TEST ONLY publisher");
    await expect(card).toContainText("TEST ONLY demand update");
    await expect(card.locator('footer time[datetime="2026-11-30T14:58:00.000Z"]')).toContainText("Nov 30 · 14:58 UTC");
    await expectWithinViewportX(card);
    expect(attentionReads(api.reads, feed.asset)).toEqual([{ path: "/api/v2/attention", search: `?asset=${feed.asset}&limit=10` }]);
  }
  expect(api.reads.filter(read => read.path === "/api/markets")).toHaveLength(1);
  expect(api.evaluations).toBe(0);
  await expectNoHorizontalOverflow(page);
});

test("each asset Refresh reads only that panel and leaves the other feeds alone", async ({ page, api }) => {
  await page.goto("/");
  for (const feed of feeds) await expect(page.getByRole("region", { name: feed.name, exact: true })).toHaveAttribute("data-state", "ready");
  for (const [index, feed] of feeds.entries()) {
    const other = feeds[index === 0 ? 1 : 0]!;
    const otherReads = attentionReads(api.reads, other.asset).length;
    const marketReads = api.reads.filter(read => read.path === "/api/markets").length;
    const panel = page.getByRole("region", { name: feed.name, exact: true });
    await panel.getByRole("button", { name: feed.refresh, exact: true }).click();
    await expect.poll(() => attentionReads(api.reads, feed.asset).length).toBe(2);
    await expect(panel).toHaveAttribute("data-state", "ready");
    await expect(panel.locator(".home-attention-card")).toContainText("72.5");
    expect(attentionReads(api.reads, other.asset)).toHaveLength(otherReads);
    expect(api.reads.filter(read => read.path === "/api/markets")).toHaveLength(marketReads);
  }
  expect(api.evaluations).toBe(0);
});

test("a loading stock snapshot is honest and does not hold back the crypto panel", async ({ page, api }) => {
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/**/attention?*", async route => {
    const asset = new URL(route.request().url()).searchParams.get("asset") === "crypto" ? "crypto" : "equity";
    if (asset === "equity") await held;
    await route.fulfill({ json: attentionFixture(asset) });
  });
  try {
    await page.goto("/");
    const stock = page.getByRole("region", { name: "Stock attention", exact: true });
    await expect(stock).toHaveAttribute("data-state", "loading");
    await expect(stock.getByRole("status")).toContainText("Reading feed…");
    await expect(stock.locator(".home-attention-card")).toHaveCount(0);
    await expect(stock.getByRole("button", { name: "Refresh stock attention", exact: true })).toBeDisabled();
    await expect(page.getByRole("region", { name: "Crypto attention", exact: true })).toHaveAttribute("data-state", "ready");
    release();
    await expect(stock).toHaveAttribute("data-state", "ready");
    await expect(stock.locator(".home-attention-card")).toHaveCount(1);
    expect(api.evaluations).toBe(0);
  } finally { release(); }
});

for (const mode of ["http-error", "malformed", "empty", "future-snapshot"] as const) {
  test(`stock ${mode} never fabricates findings and can recover without refreshing crypto`, async ({ page, api }) => {
    let recovered = false;
    await page.route("**/api/**/attention?*", async route => {
      const asset = new URL(route.request().url()).searchParams.get("asset") === "crypto" ? "crypto" : "equity";
      const data = attentionFixture(asset);
      if (asset === "crypto" || recovered) { await route.fulfill({ json: data }); return; }
      if (mode === "http-error") { await route.fulfill({ status: 503, json: { error: "TEST_ONLY_unavailable" } }); return; }
      if (mode === "malformed") { await route.fulfill({ json: { ranking: null } }); return; }
      if (mode === "empty") { data.ranking = []; data.status = "empty"; }
      if (mode === "future-snapshot") data.generated_at = "2026-11-30T15:00:20.000Z";
      await route.fulfill({ json: data });
    });
    await page.goto("/");
    const stock = page.getByRole("region", { name: "Stock attention", exact: true });
    const crypto = page.getByRole("region", { name: "Crypto attention", exact: true });
    await expect(stock).toHaveAttribute("data-state", mode === "empty" ? "ready" : "error");
    await expect(stock.locator(".home-attention-card")).toHaveCount(0);
    await expect(stock).toContainText(mode === "empty" ? "Nothing current in this preview." : "unavailable or expired");
    await expect(stock).not.toContainText(/72\.5|\+1\.50%|TEST ONLY demand update/);
    await expect(crypto).toHaveAttribute("data-state", "ready");
    await expect(crypto.locator(".home-attention-card")).toHaveCount(1);
    recovered = true;
    await stock.getByRole("button", { name: "Refresh stock attention", exact: true }).click();
    await expect(stock.locator(".home-attention-card")).toHaveCount(1);
    await expect(stock).toHaveAttribute("data-state", "ready");
    await expect(crypto.locator(".home-attention-card")).toHaveCount(1);
    expect(api.evaluations).toBe(0);
    await expectNoHorizontalOverflow(page);
  });
}

test("independent news remains news-only, without an invented attention score, price or measured move", async ({ page, api }) => {
  await page.route("**/api/**/attention?*", async route => {
    const asset = new URL(route.request().url()).searchParams.get("asset") === "crypto" ? "crypto" : "equity";
    const data = attentionFixture(asset), row = data.ranking[0]!;
    data.ranking = [];
    data.news_discoveries = [{ beat_id: row.beat_id, ticker: row.ticker, label: row.label, asset,
      known_at: row.evaluated_at, expires_at: row.expires_at, priority: 40,
      score_kind: "heuristic_evidence_priority_not_probability",
      report: { ...row.news[0]!, report_id: "TEST_ONLY_independent", title: "TEST ONLY independent news discovery",
        model: "TEST_ONLY_model", request_hash: "TEST_ONLY_hash", scored_at: row.evaluated_at,
        product: .67, recency_weight: .99, contribution: .66 } }];
    await route.fulfill({ json: data });
  });
  await page.goto("/");
  for (const feed of feeds) {
    const panel = page.getByRole("region", { name: feed.name, exact: true });
    await expect(panel).toHaveAttribute("data-state", "ready");
    const card = panel.locator(".home-attention-card");
    await expect(card).toHaveCount(1);
    await expect(card).toContainText("News only");
    await expect(card).toContainText("TEST ONLY independent news discovery");
    await expect(card).toContainText("TEST ONLY publisher");
    await expect(card.locator('a[href="https://example.test/report"]')).toHaveCount(1);
    await expect(card).not.toContainText(/72\.5|40\s*\/\s*100|1\.50%|\$|24\s*h/i);
  }
  expect(api.evaluations).toBe(0);
});

test("expiry hides saved findings; an expired reread never restores cards or triggers a model", async ({ page, api }) => {
  // Freeze before navigation so page load cannot skip the 49 ms between hiding and rereading.
  await page.clock.install({ time: new Date(Date.parse(AT) - 60_000) });
  await page.clock.pauseAt(new Date(AT));
  await page.goto("/");
  for (const feed of feeds) await expect(page.getByRole("region", { name: feed.name, exact: true }).locator(".home-attention-card")).toHaveCount(1);
  await page.clock.runFor(60_001);
  for (const feed of feeds) {
    await expect(page.getByRole("region", { name: feed.name, exact: true }).locator(".home-attention-card")).toHaveCount(0);
    expect(attentionReads(api.reads, feed.asset)).toHaveLength(1);
  }
  // The shared reader can refresh at its saved deadline; the same expired snapshot stays suppressed.
  await page.clock.runFor(100);
  for (const feed of feeds) {
    await expect.poll(() => attentionReads(api.reads, feed.asset).length).toBe(2);
    await expect(page.getByRole("region", { name: feed.name, exact: true }).locator(".home-attention-card")).toHaveCount(0);
  }
  expect(api.evaluations).toBe(0);
});

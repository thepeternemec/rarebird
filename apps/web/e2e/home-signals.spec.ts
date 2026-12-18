import { test, expect, AT, polymarketSnapshot } from "./fixtures";
import { expectNoHorizontalOverflow, expectWithinViewportX } from "./assertions";

const feedName = "Questions worth watching.";
const attentionReads = [
  { path: "/api/v2/attention", search: "?asset=crypto&limit=10" },
  { path: "/api/v2/attention", search: "?asset=equity&limit=10" },
];
const sortedReads = (reads: typeof attentionReads) => [...reads].sort((a, b) => `${a.path}${a.search}`.localeCompare(`${b.path}${b.search}`));
const homeReads = sortedReads([{ path: "/api/markets", search: "" }, ...attentionReads]);

test("home reads one snapshot per feed, ranks valid contracts, preserves actual prices and exact external links", async ({ page, api }) => {
  await page.goto("/");
  const feed = page.getByRole("region", { name: feedName, exact: true });
  await expect(feed).toHaveAttribute("data-state", "ready");
  const cards = feed.locator(".pm-market-card");
  await expect(cards).toHaveCount(8);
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
  await expect(feed).toContainText("Shared 5-minute cache, not streaming quotes");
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
  await page.route("**/api/markets", async route => {
    calls++;
    if (calls === 1) await held;
    await route.fulfill({ json: polymarketSnapshot() });
  });
  try {
    await page.goto("/");
    const feed = page.getByRole("region", { name: feedName, exact: true });
    await expect(feed.getByRole("status")).toContainText("Reading Polymarket");
    await expect(feed.locator(".pm-market-card")).toHaveCount(0);
    await expect(feed.getByRole("button", { name: "Refresh Polymarket feed" })).toBeDisabled();
    expect(calls).toBe(1);
    release();
    await expect(feed).toHaveAttribute("data-state", "ready");
    for (const name of ["Stock attention", "Crypto attention"]) {
      await expect(page.getByRole("region", { name, exact: true })).toHaveAttribute("data-state", "ready");
    }
    await page.clock.fastForward(360_000);
    await expect(feed.getByRole("status")).toContainText("Snapshot may be out of date");
    await page.evaluate(() => {
      window.dispatchEvent(new Event("focus"));
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.getByRole("button", { name: "Pause dot animation" }).click();
    expect(calls).toBe(1);
    await feed.getByRole("button", { name: "Refresh Polymarket feed" }).click();
    await expect(feed).toHaveAttribute("data-state", "ready");
    await expect(feed.getByRole("status")).toContainText("Snapshot loaded");
    expect(calls).toBe(2);
    // This page route handles Polymarket; asset readers independently reread at their saved expiry.
    await expect.poll(() => sortedReads(api.reads)).toEqual(sortedReads([...attentionReads, ...attentionReads]));
    expect(api.evaluations).toBe(0);
  } finally { release(); }
});

for (const mode of ["http-error", "malformed", "empty"] as const) {
  test(`home ${mode} is not replaced with invented odds and can be refreshed`, async ({ page }) => {
    let recovered = false;
    await page.route("**/api/markets", route => recovered
      ? route.fulfill({ json: polymarketSnapshot() })
      : mode === "http-error" ? route.fulfill({ status: 502, json: { error: "TEST_ONLY_unavailable" } })
        : route.fulfill({ json: mode === "malformed" ? { markets: null } : { markets: [] } }));
    await page.goto("/");
    const feed = page.getByRole("region", { name: feedName, exact: true });
    await expect(feed).toHaveAttribute("data-state", mode === "empty" ? "ready" : "error");
    await expect(feed.locator(".pm-market-card")).toHaveCount(0);
    await expect(feed).toContainText(mode === "empty" ? "No open markets in this snapshot." : "no sample odds are shown");
    await expect(feed.getByRole("link", { name: "Open Polymarket", exact: true })).toHaveAttribute("href", "https://polymarket.com");
    recovered = true;
    await feed.getByRole("button", { name: "Refresh Polymarket feed" }).click();
    await expect(feed.locator(".pm-market-card")).toHaveCount(8);
    await expect(feed).toHaveAttribute("data-state", "ready");
    await expectNoHorizontalOverflow(page);
  });
}

test("hero dot waves pause with the keyboard and remain static under reduced motion", async ({ page, api }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const waves = page.locator(".flight-dots");
  const canvas = waves.locator("canvas");
  // Sample a strip through the wave instead of relying on CSS or a "running" flag.
  const pixels = () => canvas.evaluate((el: HTMLCanvasElement) =>
    el.getContext("2d")!.getImageData(Math.floor(el.width * .58), 0, 1, el.height).data
      .reduce((sum, value, i) => sum + value * (i + 1), 0));
  const settled = async () => {
    const frozen = await pixels();
    await page.evaluate(() => new Promise<void>(resolve => {
      let frames = 6;
      function step() { if (--frames) requestAnimationFrame(step); else resolve(); }
      requestAnimationFrame(step);
    }));
    expect(await pixels()).toBe(frozen);
    return frozen;
  };
  await expect(waves).toHaveAttribute("aria-hidden", "true");
  await expect(canvas).toHaveCSS("opacity", "1");
  const firstFrame = await pixels();
  await expect.poll(pixels).not.toBe(firstFrame);
  const pause = page.getByRole("button", { name: "Pause dot animation", exact: true });
  await pause.focus();
  await page.keyboard.press("Space");
  const resume = page.getByRole("button", { name: "Resume dot animation", exact: true });
  await expect(resume).toHaveAttribute("aria-pressed", "true");
  const pausedFrame = await settled();
  await page.keyboard.press("Enter");
  await expect(pause).toHaveAttribute("aria-pressed", "false");
  await expect.poll(pixels).not.toBe(pausedFrame);
  await page.locator("#hyperliquid").scrollIntoViewIfNeeded();
  await expect(canvas).not.toBeInViewport();
  const offscreenFrame = await settled();
  await pause.scrollIntoViewIfNeeded();
  await expect.poll(pixels).not.toBe(offscreenFrame);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(canvas).toHaveCSS("opacity", "0");
  await settled();
  await expect(pause).toBeHidden();
  await expect.poll(() => sortedReads(api.reads)).toEqual(homeReads);
  await expectNoHorizontalOverflow(page);
});

test("server HTML keeps hero navigation and native FAQs usable without scripts, not fake market examples", async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, javaScriptEnabled: false });
  try {
    await page.goto("/");
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.getByRole("link", { name: "Explore prediction markets", exact: true })).toHaveAttribute("href", "/app/markets");
    const question = page.locator("summary").filter({ hasText: "chance of winning" });
    await question.click();
    await expect(page.getByText(/Relevance measures/)).toBeVisible();
    await expect(page.locator(".pm-market-card")).toHaveCount(0);
    await expect(page.getByRole("region", { name: feedName, exact: true })).not.toContainText("Example data");
  } finally { await page.close(); }
});

import { test, expect, NVDA, AAPL, BTC, AT, PUBLISHED_AT, COLLECTED_AT, HEADLINES, PRICE_HISTORY, originalURL, relatedURL } from "./fixtures";
import { expectMainDataAboveFold, expectNoHorizontalOverflow, expectProviderSeries, expectReadable, expectWithinViewportX } from "./assertions";

const stocksURL = "/app/stocks";
const cryptoURL = "/app/crypto";

test("stock list renders attributed numeric observations even when the detector has no active session", async ({ page, api }) => {
  await page.goto(stocksURL);
  const list = page.getByRole("region", { name: "Stock market list", exact: true });
  const nvda = list.getByRole("link", { name: /NVDA/ });
  const apple = list.getByRole("link", { name: /AAPL/ });
  await expect(nvda).toContainText("$184.32");
  await expect(nvda).toContainText("+2.75%");
  await expect(apple).toContainText("$237.81");
  await expect(apple).toContainText("-1.25%");
  await expect(nvda.locator("time")).toHaveAttribute("datetime", AT);
  await expectMainDataAboveFold(page, nvda);
  await expectReadable(nvda.locator("b"));
  await expectReadable(nvda.locator(".mt-price-move"));
  await expectReadable(apple.locator(".mt-price-move"));
  await expectWithinViewportX(nvda);
  await expect(page.getByRole("region", { name: "Current setups", exact: true })).toContainText("No active setups to review");
  expect(api.reads.some(read => read.path.endsWith("/stock-quotes"))).toBe(true);
  await expectNoHorizontalOverflow(page);
});

test("stock selection keeps original asset reporting, publisher links and distinct timestamps", async ({ page, api }) => {
  await page.goto(`${stocksURL}?beat=${NVDA.beat_id}`);
  const price = page.getByRole("region", { name: "Stock price", exact: true });
  await expect(price).toContainText("$184.32");
  await expect(price).toContainText("+2.75%");
  await expect(price).toContainText("Last trade");
  await expect(price).toContainText("IEX");
  await expect(price.locator("time").first()).toHaveAttribute("datetime", AT);
  const reporting = page.getByRole("region", { name: "Latest news", exact: true });
  const original = reporting.getByRole("link", { name: HEADLINES[NVDA.beat_id], exact: true });
  await expect(original).toHaveAttribute("href", originalURL(NVDA.beat_id));
  await expect(original).toHaveAttribute("target", "_blank");
  await expect(reporting).toContainText("Fixture Wire");
  await expect(reporting.locator(`time[datetime='${PUBLISHED_AT}']`).first()).toBeVisible();
  await expect(reporting.locator(`time[datetime='${COLLECTED_AT}']`)).toBeVisible();
  await expect(reporting).not.toContainText(HEADLINES[AAPL.beat_id]!);
  await expectReadable(original);
  const more = reporting.locator("summary").filter({ hasText: "1 more report" });
  await more.focus();
  await page.keyboard.press("Enter");
  await expect(reporting.getByRole("link", { name: "Fixture follow-up: a separate publisher describes the announcement", exact: true })).toHaveAttribute("href", relatedURL(NVDA.beat_id));
  expect(api.reads.filter(read => read.path.endsWith("/stories")).every(read => new URLSearchParams(read.search).get("beat_id") === NVDA.beat_id)).toBe(true);
  await expectNoHorizontalOverflow(page);
});

test("catalog dropdown supports keyboard selection and Escape without guessing the asset", async ({ page }) => {
  await page.goto(stocksURL);
  const search = page.getByRole("combobox", { name: "Search ticker or company", exact: true });
  await search.fill("NVDA");
  const option = page.getByRole("option", { name: /NVIDIA/i });
  await expect(option).toBeVisible();
  await search.press("ArrowDown");
  await expect(option).toHaveAttribute("aria-selected", "true");
  await expect(search).toHaveAttribute("aria-activedescendant", await option.getAttribute("id") as string);
  await search.press("Escape");
  await expect(search).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  // Reopen with a real focus transition; the same exact result is then keyboard-selectable.
  await search.blur();
  await search.focus();
  await expect(option).toBeVisible();
  await search.press("ArrowDown");
  await search.press("Enter");
  await expect(page).toHaveURL(new RegExp(`\\?beat=${NVDA.beat_id}(?:$|&)`));
  await expect(page.getByRole("region", { name: "Latest news", exact: true }).getByRole("link", { name: HEADLINES[NVDA.beat_id], exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("saved market filter works and survives a reload without a backend mutation", async ({ page }) => {
  await page.goto(stocksURL);
  const list = page.getByRole("region", { name: "Stock market list", exact: true });
  await expect(list.getByRole("link", { name: /NVDA/ })).toContainText("$184.32");
  const save = list.getByRole("button", { name: "Save NVDA", exact: true });
  await save.focus();
  await page.keyboard.press("Space");
  await expect(list.getByRole("button", { name: "Unsave NVDA", exact: true })).toHaveAttribute("aria-pressed", "true");
  await list.getByRole("button", { name: "Saved", exact: true }).click();
  await expect(list.getByRole("link", { name: /NVDA/ })).toBeVisible();
  await expect(list.getByRole("link", { name: /AAPL/ })).toHaveCount(0);
  await page.reload();
  await expect(list.getByRole("button", { name: "Unsave NVDA", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("legacy crypto saves migrate once and both stars stay synchronized across detail, list and tabs", async ({ context, page }) => {
  await context.addInitScript(() => {
    // Seed once per isolated browser context, not on reload or when a second tab opens.
    if (localStorage.getItem("e2e:watchlist-migration-seeded")) return;
    localStorage.setItem("rarebird:workspace-watchlist:crypto", JSON.stringify(["ethereum"]));
    localStorage.setItem("rarebird:crypto-watchlist", JSON.stringify(["bitcoin"]));
    localStorage.setItem("e2e:watchlist-migration-seeded", "true");
  });
  await page.goto(`${cryptoURL}?coin=bitcoin`);
  const list = page.getByRole("region", { name: "Crypto market list", exact: true });
  const detail = page.getByRole("region", { name: "Market investigation", exact: true });
  await expect(list.getByRole("button", { name: "Unsave BTC", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(list.getByRole("button", { name: "Unsave ETH", exact: true })).toHaveAttribute("aria-pressed", "true");
  const remove = detail.getByRole("button", { name: "Remove Bitcoin from watchlist", exact: true });
  await expect(remove).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("rarebird:workspace-watchlist:crypto") ?? "[]").sort())).toEqual(["bitcoin", "ethereum"]);

  await remove.focus();
  await page.keyboard.press("Space");
  await expect(detail.getByRole("button", { name: "Save Bitcoin to watchlist", exact: true })).toHaveAttribute("aria-pressed", "false");
  await expect(list.getByRole("button", { name: "Save BTC", exact: true })).toHaveAttribute("aria-pressed", "false");
  await list.getByRole("button", { name: "Saved", exact: true }).click();
  await expect(list.getByRole("link", { name: /ETH/ })).toBeVisible();
  await expect(list.getByRole("link", { name: /BTC/ })).toHaveCount(0);

  // The untouched legacy key must not resurrect an intentional unsave on the next read.
  await page.reload();
  await expect(list.getByRole("button", { name: "Save BTC", exact: true })).toHaveAttribute("aria-pressed", "false");
  await expect(detail.getByRole("button", { name: "Save Bitcoin to watchlist", exact: true })).toHaveAttribute("aria-pressed", "false");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("rarebird:workspace-watchlist:crypto") ?? "[]"))).toEqual(["ethereum"]);

  // List -> detail is the reverse same-document direction (custom change event).
  await list.getByRole("button", { name: "Save BTC", exact: true }).click();
  await expect(detail.getByRole("button", { name: "Remove Bitcoin from watchlist", exact: true })).toHaveAttribute("aria-pressed", "true");

  // A real second page verifies the native storage-event path, not a manually dispatched event.
  const peer = await context.newPage();
  await peer.clock.setFixedTime(new Date(AT));
  await peer.goto(`${cryptoURL}?coin=bitcoin`);
  await peer.getByRole("region", { name: "Market investigation", exact: true }).getByRole("button", { name: "Remove Bitcoin from watchlist", exact: true }).click();
  await expect(list.getByRole("button", { name: "Save BTC", exact: true })).toHaveAttribute("aria-pressed", "false");
  await expect(detail.getByRole("button", { name: "Save Bitcoin to watchlist", exact: true })).toHaveAttribute("aria-pressed", "false");
  await peer.close();
});

test("crypto overview plots the supplied history and renders positive and negative numeric data", async ({ page }) => {
  await page.goto(cryptoURL);
  const list = page.getByRole("region", { name: "Crypto market list", exact: true });
  const bitcoin = list.getByRole("link", { name: /BTC/ });
  const ethereum = list.getByRole("link", { name: /ETH/ });
  await expect(bitcoin).toContainText("$63,456.78");
  await expect(bitcoin).toContainText("+2.34%");
  await expect(ethereum).toContainText("$3,246.19");
  await expect(ethereum).toContainText("-1.25%");
  await expectMainDataAboveFold(page, bitcoin);
  await expectReadable(bitcoin.locator("b"));
  await expectReadable(bitcoin.locator(".mt-price-move"));
  await expectReadable(ethereum.locator(".mt-price-move"));
  await expectWithinViewportX(bitcoin);
  const history = page.getByRole("region", { name: "Bitcoin market history", exact: true });
  await expectProviderSeries(history.getByRole("img", { name: /Bitcoin.*7-day price history in USD/ }), PRICE_HISTORY);
  await expect(history).toContainText("coingecko");
  if ((page.viewportSize()?.width ?? 0) < 760) {
    const coverage = page.getByRole("region", { name: "Market and service status", exact: true });
    await coverage.focus();
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => coverage.evaluate(element => element.scrollLeft), {
      message: "All mobile coverage details remain keyboard-scrollable without hiding primary prices",
    }).toBeGreaterThan(0);
    await expectWithinViewportX(coverage);
  }
  await expectNoHorizontalOverflow(page);
});

test("crypto detail resolves its catalog identity and retains provider chart and original reporting", async ({ page, api }) => {
  await page.goto(`${cryptoURL}?coin=bitcoin`);
  const prices = page.getByRole("region", { name: "Crypto price", exact: true });
  await expect(prices).toContainText("$63,456.78");
  await expectProviderSeries(prices.getByRole("img", { name: /7-day price history/ }), PRICE_HISTORY);
  const reporting = page.getByRole("region", { name: "Latest news", exact: true });
  await expect(reporting.getByRole("link", { name: HEADLINES[BTC.beat_id], exact: true })).toHaveAttribute("href", originalURL(BTC.beat_id));
  await expect(reporting).not.toContainText(HEADLINES[NVDA.beat_id]!);
  expect(api.reads.some(read => read.path.endsWith("/topics"))).toBe(true);
  expect(api.reads.some(read => read.path.endsWith("/stories") && new URLSearchParams(read.search).get("beat_id") === BTC.beat_id)).toBe(true);
  await expectNoHorizontalOverflow(page);
});

test.describe("unavailable sources", () => {
  test.use({ scenario: { stockQuotes: "unavailable", reporting: "unavailable", discovery: "unavailable" } });
  test("failed stock and reporting reads remain explicit; no substitute price or invented headline", async ({ page }) => {
    await page.goto(`${stocksURL}?beat=${NVDA.beat_id}`);
    const price = page.getByRole("region", { name: "Stock price", exact: true });
    await expect(price).toContainText("Alpaca quote unavailable for NVDA. No substitute price is shown.");
    await expect(price).not.toContainText(/\$\s*\d/);
    const list = page.getByRole("region", { name: "Stock market list", exact: true });
    await expect(list.getByRole("link", { name: /NVDA/ }).locator("b")).toHaveText("—");
    const reporting = page.getByRole("region", { name: "Latest news", exact: true });
    await expect(reporting.getByRole("status")).toContainText("Reporting is temporarily unavailable.");
    await expect(reporting.getByRole("link")).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Recorded signals", exact: true }).getByRole("status")).toContainText("temporarily unavailable");
    await expectNoHorizontalOverflow(page);
    // Longer outage labels must not push even the first unavailable row off a phone.
    await page.goto(stocksURL);
    await expect(page.getByRole("region", { name: "Market and service status", exact: true })).toContainText("Refresh unavailable");
    const firstRow = page.getByRole("region", { name: "Stock market list", exact: true }).getByRole("link").first();
    await expectMainDataAboveFold(page, firstRow);
    await expect(firstRow).toContainText("Unavailable");
    await expectNoHorizontalOverflow(page);
  });
});

test.describe("successful empty reporting", () => {
  test.use({ scenario: { reporting: "empty", discovery: "empty", stockQuotes: "midpoint-only" } });
  test("empty news is not an outage and a quote-only response is labelled as a midpoint", async ({ page }) => {
    await page.goto(`${stocksURL}?beat=${NVDA.beat_id}`);
    const price = page.getByRole("region", { name: "Stock price", exact: true });
    await expect(price).toContainText("$184.32");
    await expect(price).toContainText("Bid–ask midpoint");
    await expect(price).not.toContainText("vs prior close");
    await expect(price).not.toContainText(/\+0(?:\.00)?%/);
    const reporting = page.getByRole("region", { name: "Latest news", exact: true });
    await expect(reporting).toContainText("No recent reports in this snapshot.");
    await expect(reporting).not.toContainText("temporarily unavailable");
    await expect(reporting.getByRole("link")).toHaveCount(0);
  });
});

test.describe("missing price history", () => {
  test.use({ scenario: { history: "none" } });
  test("current crypto prices remain visible without fabricating a seven-day line", async ({ page }) => {
    await page.goto(cryptoURL);
    const history = page.getByRole("region", { name: "Bitcoin market history", exact: true });
    await expect(history).toContainText("$63,456.78");
    await expect(history).toContainText("7-day price history unavailable");
    await expect(history.getByRole("img")).toHaveCount(0);
    const list = page.getByRole("region", { name: "Crypto market list", exact: true });
    await expect(list.getByRole("link", { name: /BTC/ })).toContainText("+2.34%");
    await expect(list.getByRole("img", { name: /7-day/ })).toHaveCount(0);
    await page.goto(`${cryptoURL}?coin=bitcoin`);
    const prices = page.getByRole("region", { name: "Crypto price", exact: true });
    await expect(prices).toContainText("$63,456.78");
    await expect(prices).toContainText("7-day price history unavailable");
    await expect(prices.getByRole("img")).toHaveCount(0);
  });
});

test.describe("unavailable crypto snapshot", () => {
  test.use({ scenario: { crypto: "unavailable" } });
  test("failed market source shows an honest empty state instead of seeded quotes or a demo chart", async ({ page }) => {
    await page.goto(cryptoURL);
    const list = page.getByRole("region", { name: "Crypto market list", exact: true });
    await expect(list.getByRole("status")).toContainText("Market prices unavailable");
    await expect(list.getByRole("link", { name: /BTC|ETH/ })).toHaveCount(0);
    await expect(page.getByRole("img", { name: /7-day price history/ })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Market investigation", exact: true })).not.toContainText("$63,456.78");
    await expectNoHorizontalOverflow(page);
  });
});

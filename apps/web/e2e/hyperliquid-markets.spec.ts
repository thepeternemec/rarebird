import { test, expect, AT } from "./fixtures";
import type { Page } from "@playwright/test";
import { expectNoHorizontalOverflow } from "./assertions";

// The general fixture defaults to NVDA. Supply BTC evidence for the BTC contract.
test.use({ scenario: { attentionAsset: "crypto" } });

const hlQuestion = "Will the BTC Hyperliquid perp mark price be above $46000 at expiry?";
const selected = (page: Page) => page.getByRole("article", { name: "Selected Hyperliquid outcome contract", exact: true });
const venueFilter = (page: Page) => page.getByRole("group", { name: "Venue filter", exact: true });

test("shared Hyperliquid contract link restores venue, contract and side on reload without a model or provider call", async ({ page, api }) => {
  await page.goto("/app/markets?venue=hyperliquid&contract=hyperliquid%3A76193%3A0&side=0");
  await expect(venueFilter(page).getByRole("button", { name: "Hyperliquid", exact: true })).toHaveAttribute("aria-pressed", "true");
  const detail = selected(page);
  await expect(detail.getByRole("heading", { level: 1, name: hlQuestion, exact: true })).toBeVisible();
  await expect(detail).toContainText("Spread7.4¢");
  await expect(detail).toContainText("100 shares · $53.694 USDC total");
  await expect(detail).toContainText("Wide spread · only 40 shares at 52.6¢");
  await expect(detail).toContainText("TEST ONLY demand update");
  await expect(detail).toContainText("TEST ONLY publisher");
  await expect(detail.getByRole("button", { name: "Check market fit", exact: true })).toHaveCount(0);
  await expect(page).toHaveURL(/venue=hyperliquid/);
  await expect(page).toHaveURL(/contract=hyperliquid%3A76193%3A0/);
  await expect(page).toHaveURL(/side=0/);
  await page.reload();
  await expect((await selected(page)).getByRole("heading", { level: 1, name: hlQuestion, exact: true })).toBeVisible();
  expect(api.reads.some(row => row.path === "/api/markets" && row.search.includes("include=hyperliquid"))).toBe(true);
  expect(api.evaluations).toBe(0);
  expect(api.blockedWrites).toEqual([]);
  await expectNoHorizontalOverflow(page);
});

test("venue filters, search and Polymarket side selection share one URL without moving the Hyperliquid book", async ({ page, api }) => {
  await page.goto("/app/markets?venue=hyperliquid&contract=hyperliquid%3A76193%3A0&side=0");
  const filters = venueFilter(page);
  await filters.getByRole("button", { name: "Polymarket", exact: true }).click();
  await expect(selected(page)).toHaveCount(0);
  await expect(page).toHaveURL(/venue=polymarket/);
  const chooser = page.getByRole("button", { name: "Choose market" });
  if (await chooser.isVisible()) await chooser.click();
  await expect(page.locator(".prediction-market-choice").first()).toBeVisible();
  await page.locator(".prediction-market-choice").first().click();
  const outcomes = page.locator(".prediction-outcomes button");
  if (await outcomes.count() > 1) await outcomes.nth(1).click();
  await expect(page).toHaveURL(/side=1/);
  await filters.getByRole("button", { name: "Hyperliquid", exact: true }).click();
  const detail = selected(page);
  await expect(detail).toContainText("Spread7.4¢");
  await expect(detail.locator("table")).toHaveCount(2);
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(selected(page)).toContainText("Spread7.4¢");
  await filters.getByRole("button", { name: "All venues", exact: true }).click();
  const search = page.getByRole("textbox", { name: "Search prediction markets", exact: true });
  await search.fill("Hyperliquid perp");
  await expect(page.locator(".prediction-market-choice")).toHaveCount(1);
  await expect(page).toHaveURL(/q=Hyperliquid(?:\+|%20)perp/);
  expect(api.evaluations).toBe(0);
  await expectNoHorizontalOverflow(page);
});

test("mobile reads the exact question, UTC expiry, spread and headline before the detailed order book", async ({ page }) => {
  await page.goto("/app/markets?venue=hyperliquid&contract=hyperliquid%3A76193%3A0&side=0");
  const detail = selected(page);
  await expect(detail.getByRole("heading", { level: 1, name: hlQuestion, exact: true })).toBeVisible();
  const bookDisclosure = detail.locator("details.hl-disclosure").filter({ hasText: "Order book & 100-share estimate" });
  await expect(bookDisclosure).not.toHaveAttribute("open", "");
  const order = await detail.evaluate(element => {
    const top = (selector: string) => element.querySelector(selector)!.getBoundingClientRect().top;
    const book = [...element.querySelectorAll("details.hl-disclosure summary")].find(row => row.textContent?.includes("Order book & 100-share estimate"))!;
    return { question: top("h1"), expiry: top(".hl-brief > div:first-child"), spread: top(".hl-brief > div:nth-child(2)"),
      headline: top(".hl-brief-headline"), book: book.getBoundingClientRect().top };
  });
  expect(order.question).toBeLessThan(order.expiry);
  expect(Math.max(order.expiry, order.spread, order.headline)).toBeLessThan(order.book);
  await bookDisclosure.locator("summary").click();
  await expect(bookDisclosure.locator("table")).toHaveCount(2);
  await expect(detail).toContainText("Dec 1, 2026, 09:30 UTC");
  await expect(detail).toContainText("TEST ONLY demand update");
  await expectNoHorizontalOverflow(page);
});

for (const path of ["/app", "/app/markets"]) test(`${path} shares one snapshot across both venues and research`, async ({ page, api }) => {
  await page.goto(path);
  const board = page.getByRole("region", { name: "Questions worth watching." });
  const poly = board.locator("#polymarket"), hyper = board.locator("#hyperliquid");
  await expect(board).toHaveAttribute("data-state", "ready");
  await expect(poly.locator(".pm-market-card").first()).toContainText("62%");
  await expect(hyper.locator(".hip-contract")).toContainText("48.9¢");
  await expect(board.locator(".perp-strip")).toContainText("$46,020");
  const a = await poly.boundingBox(), b = await hyper.boundingBox();
  if (page.viewportSize()!.width > 900) {
    expect(a!.y).toBe(b!.y);
    expect(a!.x + a!.width).toBeLessThan(b!.x);
  } else expect(a!.y + a!.height).toBeLessThan(b!.y);
  await expectNoHorizontalOverflow(page);
  await expect(poly.locator(".pm-market-card").first()).toHaveAttribute("href", "/app/markets?venue=polymarket&contract=polymarket%3Atest-prediction-10&side=0#market-research");
  if (path === "/app/markets") {
    await hyper.locator(".hip-contract").click();
    await expect(selected(page)).toContainText(hlQuestion);
    await expect(page).toHaveURL(/contract=hyperliquid%3A76193%3A0&side=0#hyperliquid-contract/);
    await page.getByRole("button", { name: "Compare feeds" }).click();
    await poly.locator(".pm-market-card").first().click();
    await expect(page.locator("#market-research h1")).toHaveText("TEST ONLY: prediction market 10?");
    await expect(page).toHaveURL(/contract=polymarket%3Atest-prediction-10&side=0#market-research/);
  }
  expect(api.reads.filter(r => r.path === "/api/markets")).toEqual([{ path: "/api/markets", search: "?include=hyperliquid" }]);
  expect(api.reads.filter(r => r.path === "/api/v2/attention")).toHaveLength(1);
  expect(api.evaluations).toBe(0);
  expect(api.blockedWrites).toEqual([]);
});

test("price levels and share sizes stay local and stop at available depth", async ({ page, api }) => {
  await page.goto("/app/markets");
  const detail = selected(page);
  await detail.getByRole("button", { name: "Share Hyperliquid contract" }).click();
  await expect(page.getByLabel("Public share link")).toHaveValue(/venue=hyperliquid&contract=hyperliquid%3A76193%3A0&side=0#hyperliquid-contract$/);
  await page.keyboard.press("Escape");
  const calculator = detail.getByRole("region", { name: "Share cost estimator" });
  await expect(calculator).toContainText("53.694 USDC");
  await expect(calculator).toContainText("34 × 54.9¢");
  await expect(page.locator(".prediction-market-choice")).toHaveCount(11);
  await expect(page.locator(".prediction-market-choice").filter({ hasText: "excluded market" })).toHaveCount(0);
  await page.getByRole("link", { name: "Search BTC contracts across venues" }).click();
  await expect(page).toHaveURL(/q=BTC/);
  await expect(page.locator(".prediction-market-choice")).toHaveCount(1);
  await expect(page.getByText(/Related only/).first()).toBeVisible();
  const level = detail.getByRole("button", { name: /Ask 53.8¢/ });
  await level.focus();
  await expect(detail.locator(".depth-tip")).toContainText("66 cumulative");
  await calculator.getByRole("button", { name: "50", exact: true }).click();
  await expect(calculator).toContainText("26.420 USDC");
  await expect(calculator).toContainText("52.840¢ average");
  await calculator.getByRole("button", { name: "250" }).click();
  await expect(calculator).toContainText("Only 116 of 250 shares");
  await expect(calculator).not.toContainText("USDC");
  const input = calculator.getByLabel("Number of shares");
  await input.fill("-2");
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await input.fill("40");
  await expect(calculator).toContainText("21.040 USDC");
  await expect(calculator).toContainText("1 ask level");
  await expectNoHorizontalOverflow(page);
  expect(api.reads.filter(r => r.path === "/api/markets")).toHaveLength(1);
  expect(api.reads.filter(r => r.path === "/api/v2/attention")).toHaveLength(1);
  expect(api.blockedWrites).toEqual([]);
  expect(api.evaluations).toBe(0);
});

test("returning after expiry clears the book, calculator and perp shortcuts without rereading", async ({ page, api }) => {
  await page.goto("/app/markets");
  await expect(selected(page).getByLabel("Number of shares")).toBeVisible();
  await page.clock.setFixedTime(new Date(Date.parse(AT) + 3600001));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(selected(page)).toHaveCount(0);
  await expect(page.getByLabel("Number of shares")).toHaveCount(0);
  await expect(page.locator(".desk-perps")).toHaveCount(0);
  await expect(page.locator("#market-research h1")).toHaveText("TEST ONLY: prediction market 10?");
  expect(api.reads.filter(r => r.path === "/api/markets")).toHaveLength(1);
  expect(api.evaluations).toBe(0);
  expect(api.blockedWrites).toEqual([]);
});

test("selected outcome, shared link and freshness label track the same Polymarket snapshot", async ({ page, api }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
  });
  await page.goto("/app/markets?venue=polymarket&contract=polymarket%3Atest-prediction-10&side=0");
  const detail = page.getByRole("article", { name: "Selected prediction market" });
  await expect(detail.locator(".pd-odds")).toContainText("62%");
  await expect(detail.locator(".pd-odds")).toContainText("+2.0 pp");
  await expect(detail.locator(".pd-stats")).toContainText("$100K");
  await detail.getByRole("button", { name: /Team B/ }).click();
  await expect(detail.locator(".pd-odds")).toContainText("38%");
  await expect(detail.locator(".pd-odds")).not.toContainText("+2.0 pp");
  await detail.getByRole("button", { name: "Share Polymarket contract" }).click();
  await expect(page.getByLabel("Public share link")).toHaveValue(/contract=polymarket%3Atest-prediction-10&side=1#market-research$/);
  await expect(page.getByRole("dialog")).toContainText("Team B");
  await page.keyboard.press("Escape");
  await detail.getByRole("button", { name: "Copy link" }).click();
  await expect(detail.getByLabel("Contract link")).toHaveValue(/contract=polymarket%3Atest-prediction-10&side=1#market-research$/);
  await page.clock.setFixedTime(new Date(Date.parse(AT) + 301000));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(detail.locator(".pd-path time")).toContainText("Stale");
  await expectNoHorizontalOverflow(page);
  expect(api.reads.filter(r => r.path === "/api/markets")).toHaveLength(1);
  expect(api.evaluations).toBe(0);
  expect(api.blockedWrites).toEqual([]);
});

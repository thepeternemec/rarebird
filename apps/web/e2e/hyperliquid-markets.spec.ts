import { test, expect } from "./fixtures";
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
    const top = selector => element.querySelector(selector)!.getBoundingClientRect().top;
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

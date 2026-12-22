import { test, expect, AT, polymarketSnapshot } from "./fixtures";
import { expectNoHorizontalOverflow } from "./assertions";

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

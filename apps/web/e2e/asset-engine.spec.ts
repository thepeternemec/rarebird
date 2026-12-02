import { test, expect } from "./fixtures";
import { expectNoHorizontalOverflow } from "./assertions";

test("asset engine reads without inference, evaluates explicitly, and reroutes locally", async ({ page, api }) => {
  await page.goto("/app/engine");
  await expect(page.getByRole("heading", { name: "Apple AAPL", exact: true })).toBeVisible();
  const evaluate = page.getByRole("button", { name: "Evaluate latest 3 headlines", exact: true });
  await expect(evaluate).toBeEnabled();
  expect(api.evaluations).toBe(0);
  await expect(page.locator(".ae-probabilities")).toHaveCount(0);
  await evaluate.click();
  await expect(page.locator(".ae-results-status")).toHaveText("3 evaluated · 1 accepted · 1 for review · 1 excluded");
  expect(api.evaluations).toBe(1);
  const fruit = page.getByRole("article").filter({ hasText: "Apple orchard expands its fruit harvest" });
  await expect(fruit).toContainText("Excluded");
  await expect(fruit).toContainText("1.0%");
  await page.getByRole("slider", { name: "Accept identity at", exact: true }).focus();
  await page.keyboard.press("End");
  await expect(page.locator(".ae-results-status")).toHaveText("3 evaluated · 0 accepted · 2 for review · 1 excluded");
  expect(api.evaluations).toBe(1);
  await page.getByRole("button", { name: "Review 2", exact: true }).click();
  await expect(page.locator(".ae-headline")).toHaveCount(2);
  await expect(page.getByRole("link", { name: /Cupertino's iPhone maker/ })).toHaveAttribute("href", "https://example.com/fixture-semantic-0");
  await page.getByRole("button", { name: "Bitcoin BTC", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Bitcoin BTC", exact: true })).toBeVisible();
  await expect(page.locator(".ae-probabilities")).toHaveCount(0);
  await expect(page.locator(".ae-coverage")).toContainText("bitcoin");
  expect(api.evaluations).toBe(1);
  await expectNoHorizontalOverflow(page);
});

test.describe("provider failure", () => {
  test.use({ scenario: { engine: "unavailable" } });
  test("evaluation failure leaves the raw sources visible without zero probabilities", async ({ page, api }) => {
    await page.goto("/app/engine");
    await page.getByRole("button", { name: "Evaluate latest 3 headlines", exact: true }).click();
    await expect(page.locator(".ae-error[role=alert]")).toContainText("no negative match is inferred");
    await expect(page.locator(".ae-headline")).toHaveCount(3);
    await expect(page.locator(".ae-probabilities")).toHaveCount(0);
    expect(api.evaluations).toBe(1);
    await expectNoHorizontalOverflow(page);
  });
});

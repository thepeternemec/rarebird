import { test, expect } from "./fixtures";
import { expectNoHorizontalOverflow } from "./assertions";

test("stock and crypto signals remain reachable alongside prediction markets", async ({ page, api }) => {
  await page.route("**/api/run", route => route.fulfill({ json: { active: false, active_until: null } }));
  await page.route("**/api/markets", route => route.fulfill({ json: { markets: [] } }));
  await page.goto("/app/markets");
  const navigation = page.getByRole("navigation", { name: "Rarebird workspace", exact: true });
  for (const [label, path] of [["Stocks", "/app/stocks"], ["Crypto", "/app/crypto"], ["Prediction markets", "/app/markets"]]) {
    const link = navigation.getByRole("link", { name: label, exact: true });
    await expect(link).toHaveAttribute("href", path);
    await link.click();
    await expect(page).toHaveURL(new RegExp(path + "$"));
    await expect(navigation.getByRole("link", { name: label, exact: true })).toHaveAttribute("aria-current", "page");
    await expect(page.locator(".tw-terminal")).toBeVisible();
    await expectNoHorizontalOverflow(page);
  }
  expect(api.evaluations).toBe(0);
  expect(api.blockedWrites).toEqual([]);
});

test("the public market bar opens each workspace without starting a live run", async ({ page, api }) => {
  const starts: string[] = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname === "/api/run") starts.push(request.method());
  });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Rarebird workspace" });
  await expect(nav.getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
  await expectNoHorizontalOverflow(page);
  await nav.getByRole("link", { name: "Crypto" }).click();
  await expect(page.locator(".tw-terminal")).toBeVisible();
  await expect(nav.getByRole("link", { name: "Crypto" })).toHaveAttribute("aria-current", "page");
  expect(starts).toEqual([]);
  expect(api.evaluations).toBe(0);
});

test.describe("crypto preview", () => {
test.use({ scenario: { attentionAsset: "crypto" } });
test("homepage renders a saved crypto finding, then clears it on expiry", async ({ page, api }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Stocks & crypto" }).click();
  const board = page.getByRole("region", { name: "Crypto attention", exact: true });
  const bitcoin = board.getByRole("article").filter({ hasText: "BTC" });
  await expect(bitcoin.getByRole("link", { name: "Inspect BTC evidence" })).toHaveAttribute("href", "/app/crypto?beat=b_06c91290de1c#asset-window");
  await expect(bitcoin).toContainText("+1.50%");
  await expect(board).toContainText("Partial coverage");
  await page.clock.setFixedTime(new Date("2026-11-30T15:02:00Z"));
  await page.reload();
  await page.getByRole("button", { name: "Stocks & crypto" }).click();
  await expect(board).toContainText("Snapshot unavailable");
  await expect(bitcoin).toHaveCount(0);
  expect(api.evaluations).toBe(0);
});
});

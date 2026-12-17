import { test, expect } from "./fixtures";
import { expectNoHorizontalOverflow } from "./assertions";

test("stock and crypto signals remain reachable alongside prediction markets", async ({ page, api }) => {
  await page.route("**/api/run", route => route.fulfill({ json: { active: false, active_until: null } }));
  await page.route("**/api/markets", route => route.fulfill({ json: { markets: [] } }));
  await page.route("**/api/markets/news", route => route.fulfill({ json: { headlines: [] } }));
  await page.goto("/app/markets");
  const navigation = page.getByRole("navigation", { name: "Rarebird workspace", exact: true });
  for (const [label, path] of [["Stocks", "/app/stocks"], ["Crypto", "/app/crypto"], ["Prediction markets", "/app/markets"]]) {
    const link = navigation.getByRole("link", { name: label, exact: true });
    await expect(link).toHaveAttribute("href", path);
    await link.click();
    await expect(page).toHaveURL(new RegExp(path + "$"));
    await expect(navigation.getByRole("link", { name: label, exact: true })).toHaveAttribute("aria-current", "page");
    if (label !== "Prediction markets") await expect(page.locator(".tw-terminal")).toBeVisible();
    else await expect(page.getByRole("heading", { name: "Did the news move the odds?" })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  }
  expect(api.evaluations).toBe(0);
  expect(api.blockedWrites).toEqual([]);
});

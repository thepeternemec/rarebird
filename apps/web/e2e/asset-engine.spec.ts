import { test, expect, AAPL, BTC } from "./fixtures";
import { expectNoHorizontalOverflow } from "./assertions";
for (const [path, beat, destination, title] of [["/app/engine", AAPL.beat_id, "stocks", "Apple"], ["/app/forecasts", BTC.beat_id, "crypto", "Bitcoin"]]) {
  test(`retired ${path} bookmark preserves the asset in its trader window`, async ({ page, api }) => {
    await page.goto(`${path}?beat=${beat}`);
    await expect(page).toHaveURL(new RegExp(`/app/${destination}\\?beat=${beat}`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title!);
    const nav = page.getByRole("navigation", { name: "Rarebird workspace", exact: true });
    for (const section of ["Stocks", "Crypto"]) {
      const link = nav.getByRole("link", { name: section, exact: true });
      await expect(link).toHaveAttribute("href", `/app/${section.toLowerCase()}`);
      if (section.toLowerCase() === destination) await expect(link).toHaveAttribute("aria-current", "page");
    }
    await expect(page.getByRole("button", { name: /Evaluate latest/ })).toHaveCount(0);
    expect(api.evaluations).toBe(0);
    await expectNoHorizontalOverflow(page);
  });
}

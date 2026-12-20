import { test, expect } from "./fixtures";
import { attentionFixture } from "./attention-fixtures";
import { expectNoHorizontalOverflow } from "./assertions";

test("discovery sharing preserves identity, offers editable destinations, copies context and restores focus", async ({ page }) => {
 await page.emulateMedia({ reducedMotion: "reduce" });
 const data = attentionFixture(), row = data.ranking[0]!, id = "a".repeat(32); let writes = 0;
 await page.route("**/api/{v2,public/snapshots}/attention?**", route => route.fulfill({ json: data }));
 await page.route("**/api/shares", async route => { writes++; expect(route.request().postDataJSON()).toEqual({ beat_id: row.beat_id, assessment_id: row.id, evaluated_at: row.evaluated_at }); await route.fulfill({ json: { id, path: `/discoveries/${id}` } }); });
 await page.addInitScript(() => { Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (text: string) => { (window as unknown as { copied: string }).copied = text; } } }); });
 await page.goto("/app/stocks");
 const trigger = page.locator("[data-assessment-id]").first().getByRole("button", { name: "Share NVDA discovery", exact: true });
 await trigger.click(); const dialog = page.getByRole("dialog", { name: "Share NVDA discovery", exact: true });
 await expect(dialog).toBeVisible(); await expect(dialog.getByLabel("Public share link")).toHaveValue(`https://www.rarebird.network/discoveries/${id}`);
 await dialog.getByLabel("Your perspective", { exact: false }).fill("What would invalidate this?");
 for (const name of ["Post on X", "Telegram"]) { const href = await dialog.getByRole("link", { name, exact: false }).getAttribute("href"); expect(new URL(href!).searchParams.get("text")).toContain("My take: What would invalidate this?"); }
 await expect(dialog.getByRole("link")).toHaveCount(2);
 await dialog.getByRole("button", { name: "Copy finding" }).click();
 expect(await page.evaluate(() => (window as unknown as { copied: string }).copied)).toContain(row.what_changed);
 expect(await page.evaluate(() => (window as unknown as { copied: string }).copied)).toContain("Assessed 2026-11-30 15:00 UTC");
 await expect(dialog.getByRole("status")).toContainText("Finding copied");
 await expectNoHorizontalOverflow(page); await page.screenshot({ path: `${test.info().outputDir}/sharing.png`, fullPage: false });
 await page.keyboard.press("Escape"); await expect(dialog).not.toBeVisible(); await expect(trigger).toBeFocused(); expect(writes).toBe(1);
});

test("changed findings and clipboard failures explain the next action without false success", async ({ page }) => {
 await page.emulateMedia({ reducedMotion: "reduce" });
 await page.route("**/api/{v2,public/snapshots}/attention?**", route => route.fulfill({ json: attentionFixture() }));
 await page.route("**/api/shares", route => route.fulfill({ status: 409, json: { error: { message: "This finding has changed or expired. Refresh the feed and share the latest assessment." } } }));
 await page.goto("/app/stocks"); await page.locator("[data-assessment-id]").first().getByRole("button", { name: "Share NVDA discovery" }).click();
 const dialog = page.getByRole("dialog"); await expect(dialog.getByRole("alert")).toContainText("Refresh the feed"); await expect(dialog.getByRole("link", { name: "Telegram" })).toHaveCount(0);
 await page.keyboard.press("Escape");
 await page.addInitScript(() => { Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => { throw Error("Denied"); } } }); });
 await page.goto("/app/stocks?beat=b_bb964843350e#asset-window");
 await page.getByRole("article", { name: /NVIDIA.*trader window/ }).getByRole("button", { name: "Share NVDA asset view" }).click();
 const assetDialog = page.getByRole("dialog", { name: "Share NVDA research" });
 await assetDialog.getByRole("button", { name: "Copy link", exact: true }).click();
 await expect(assetDialog.getByRole("alert")).toContainText("Select and copy"); await expect(assetDialog.getByRole("status")).toHaveCount(0);
 await expect(assetDialog.getByLabel("Public share link")).toHaveValue("https://www.rarebird.network/app/stocks?beat=b_bb964843350e#asset-window");
});

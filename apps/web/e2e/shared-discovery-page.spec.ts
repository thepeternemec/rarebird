import { test, expect } from "./fixtures";
import { expectNoHorizontalOverflow } from "./assertions";
// Run against the disposable share database fixture; ordinary UI runs have no database.
test.skip(process.env.RAREBIRD_SHARE_PAGE_TEST !== "1", "Requires the local seven-day share fixtures");
test("shared page preserves expired assessment, hides evidence until requested, and publishes honest preview metadata", async ({ page, request }) => {
 const path = `/discoveries/${"a".repeat(32)}`;
 const response = await page.goto(path); expect(response?.status()).toBe(200);
 await expect(page.getByRole("heading", { level: 1 })).toHaveText("TEST ONLY measured move with reported demand update.");
 await expect(page.getByText("Assessment expired · saved for discussion", { exact: true })).toBeVisible();
 const details = page.locator(".rb-discovery-evidence");
 await expect(details.getByText("TEST ONLY demand update", { exact: true })).not.toBeVisible();
 await details.locator("summary").click();
 await expect(details.getByRole("link", { name: /TEST ONLY demand update/ })).toHaveAttribute("href", "https://example.test/report");
 await expect(page.getByRole("link", { name: "Open current NVDA view" })).toHaveAttribute("href", "/app/stocks?beat=b_bb964843350e#asset-window");
 await expect(page.locator('head meta[name="robots"]')).toHaveAttribute("content", /noindex/);
 await expect(page.locator('head meta[property="og:url"]')).toHaveAttribute("content", `https://www.rarebird.network${path}`);
 const image = await request.get(`${path}/image`); expect(image.status()).toBe(200); expect(image.headers()["content-type"]).toContain("image/png");
 const bytes = await image.body(); expect(bytes.readUInt32BE(16)).toBe(1200); expect(bytes.readUInt32BE(20)).toBe(630);
 await expectNoHorizontalOverflow(page); await page.screenshot({ path: `${test.info().outputDir}/discovery.png`, fullPage: true });
 await page.getByRole("button", { name: "Share NVDA discovery" }).click(); await expect(page.getByLabel("Public share link")).toHaveValue(`https://www.rarebird.network${path}`);
});
test("a snapshot older than seven days is unavailable even before physical cleanup", async ({ page }) => {
 const response = await page.goto(`/discoveries/${"b".repeat(32)}`); expect(response?.status()).toBe(404);
 await expect(page.getByRole("heading", { name: "This finding is no longer available." })).toBeVisible();
});

test("explicit share click crosses the real API and database and opens the frozen public finding", async ({ page, request }) => {
 const response = await request.get("/api/v2/attention?beat_id=b_bb964843350e&limit=1"); expect(response.status()).toBe(200);
 const feed = await response.json(); expect(feed.ranking).toHaveLength(1);
 await page.clock.setFixedTime(new Date(feed.generated_at));
 await page.emulateMedia({ reducedMotion: "reduce" });
 await page.route("**/api/{v2,public/snapshots}/attention?**", route => route.fulfill({ json: feed }));
 // The fixture blocks all writes by default. Allow only this explicit, local sharing action.
 await page.route("**/api/shares", route => route.continue());
 await page.goto("/"); await page.locator("[data-assessment-id]").first().getByRole("button", { name: "Share NVDA discovery" }).click();
 const input = page.getByLabel("Public share link"); await expect(input).toHaveValue(/^https:\/\/www.rarebird.network\/discoveries\/[a-f0-9]{32}$/);
 const url = new URL(await input.inputValue()); await page.goto(url.pathname);
 await expect(page.getByRole("heading", { level: 1 })).toHaveText(feed.ranking[0].what_changed);
 await expect(page.getByText("Saved assessment · check the current view before acting", { exact: true })).toBeVisible();
});

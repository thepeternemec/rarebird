import { test, expect } from "./fixtures";
import { attentionFixture } from "./attention-fixtures";
import { expectNoHorizontalOverflow } from "./assertions";

async function mount(page: import("@playwright/test").Page, reducedMotion: "reduce" | "no-preference") {
  await page.emulateMedia({ reducedMotion });
  const data = attentionFixture();
  data.ranking.push({ ...attentionFixture("crypto").ranking[0]!, id: "TEST_ONLY_crypto" }, { ...data.ranking[0]!, id: "TEST_ONLY_second", ticker: "TEST", label: "TEST ONLY second asset" });
  await page.route("**/api/{v2,public/snapshots}/attention?**", route => route.fulfill({ json: data }));
  await page.goto("/");
  const panel = page.getByRole("region", { name: "Market attention. In motion.", exact: true });
  await expect(panel.locator("[data-assessment-id]")).toHaveCount(3);
  return panel;
}

test("compact live blocks move right to left, pause and resume without more reads or inference", async ({ page, api }) => {
  let reads = 0; page.on("request", request => { if (["/api/v2/attention", "/api/public/snapshots/attention"].includes(new URL(request.url()).pathname)) reads++; });
  const panel = await mount(page, "no-preference");
  const track = panel.locator(".ha-track"), marquee = panel.locator(".ha-marquee");
  await expect(track).toHaveCSS("animation-name", "ha-roll-left");
  await expect(track).toHaveCSS("animation-play-state", "running");
  const positions = await track.evaluate(element => {
    const animation = element.getAnimations()[0]!;
    animation.pause(); animation.currentTime = 1000;
    const first = new DOMMatrix(getComputedStyle(element).transform).m41;
    animation.currentTime = 2000;
    const second = new DOMMatrix(getComputedStyle(element).transform).m41;
    animation.play(); return { first, second };
  });
  expect(positions.second).toBeLessThan(positions.first); expect(positions.first).toBeLessThan(0);
  const readsBefore = reads;
  await panel.getByRole("button", { name: "Pause attention feed", exact: true }).click();
  await expect(marquee).toHaveAttribute("data-paused", "true");
  await expect(track).toHaveCSS("animation-play-state", "paused");
  await panel.getByRole("button", { name: "Resume attention feed", exact: true }).click();
  await expect(track).toHaveCSS("animation-play-state", "running");
  expect(reads).toBe(readsBefore); expect(api.evaluations).toBe(0); expect(api.blockedWrites).toEqual([]);
  expect((await panel.locator("[data-assessment-id]").first().boundingBox())!.height).toBeLessThanOrEqual(240);
  await expectNoHorizontalOverflow(page);
});

test("visual repeats are hidden from assistive navigation and focus exposes a static original list", async ({ page }) => {
  const panel = await mount(page, "no-preference");
  const copies = panel.locator('.ha-group-copy a, .ha-repeat a');
  expect(await copies.count()).toBeGreaterThan(0);
  for (const copy of await copies.all()) await expect(copy).toHaveAttribute("tabindex", "-1");
  await page.keyboard.press("Tab");
  await panel.locator("[data-assessment-id]").first().locator("h3 a").focus();
  await expect(panel.locator(".ha-track")).toHaveCSS("animation-name", "none");
  await expect(panel.locator(".ha-group-copy")).toBeHidden();
  await expect(panel.locator(".ha-marquee")).toHaveCSS("overflow-x", "auto");
  await expect(panel.locator("[data-assessment-id]").first().locator("h3 a")).toBeFocused();
  await expectNoHorizontalOverflow(page);
});

test("a visual loop copy still opens its exact asset when clicked", async ({ page, api }) => {
  const panel = await mount(page, "no-preference");
  await panel.locator(".ha-track").evaluate(element => { const animation = element.getAnimations()[0]!; animation.pause(); animation.currentTime = 59000; });
  await panel.locator(".ha-group-copy h3 a").first().click();
  await expect(page).toHaveURL(/\/app\/stocks\?beat=b_bb964843350e#asset-window$/);
  expect(api.evaluations).toBe(0); expect(api.blockedWrites).toEqual([]);
});

test("reduced motion keeps only original compact blocks in a manually scrollable strip", async ({ page, api }) => {
  const panel = await mount(page, "reduce");
  await expect(panel.locator(".ha-track")).toHaveCSS("animation-name", "none");
  await expect(panel.locator(".ha-group-copy")).toBeHidden();
  await expect(panel.getByRole("button", { name: "Pause attention feed", exact: true })).toBeHidden();
  await expect(panel.locator(".ha-marquee")).toHaveCSS("overflow-x", "auto");
  await expect(panel).toContainText("Looping 3 current findings");
  if ((page.viewportSize()?.width ?? 0) < 900) {
    const scroll = await panel.locator(".ha-marquee").evaluate(element => { element.scrollLeft = 120; return element.scrollLeft; });
    expect(scroll).toBeGreaterThan(0);
  }
  expect(api.evaluations).toBe(0); await expectNoHorizontalOverflow(page);
});

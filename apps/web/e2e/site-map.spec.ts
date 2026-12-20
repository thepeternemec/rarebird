import { test, expect } from "./fixtures";
import { expectNoHorizontalOverflow } from "./assertions";
import { INDEXABLE_PATHS, PROFILES } from "../lib/seo";

test("the public directory covers every canonical destination and keeps shortcuts out of XML", async ({ page }) => {
  await page.goto("/sitemap");
  const directory = page.locator("main");
  await expect(directory.getByRole("heading", { name: "Site map", exact: true })).toBeVisible();
  expect((await directory.locator("h1").boundingBox())!.y).toBeGreaterThanOrEqual((await page.locator(".rb-home-header").boundingBox())!.height);
  const links = await directory.locator("a").evaluateAll(nodes => nodes.map(a => a.getAttribute("href")!));
  const canonical = links.filter(path => !/[?#]/.test(path) && path !== "/sitemap.xml");
  expect(canonical.sort()).toEqual(INDEXABLE_PATHS.filter(path => path !== "/sitemap").sort());
  expect(new Set(links).size).toBe(links.length);
  expect(links).toContain("/sitemap.xml");
  await expectNoHorizontalOverflow(page);
});

test("landing and trading pages share one footer with direct routes, support and community links", async ({ page, api }) => {
  const footer = page.locator("footer.rb-site-footer");
  for (const path of ["/", "/app", "/app/crypto", "/app/stocks", "/app/markets"]) {
    await page.goto(path);
    await expect(footer).toHaveCount(1);
    await expect(footer.getByRole("link", { name: "Contact support" })).toHaveAttribute("href", "mailto:hello@rarebird.network");
    await expect(footer.getByRole("link", { name: "Site map" })).toHaveAttribute("href", "/sitemap");
    const community = footer.getByRole("navigation", { name: "Community" });
    await expect(community.getByRole("link")).toHaveCount(2);
    await expect(footer.getByRole("navigation", { name: "Footer Developers" }).getByRole("link", { name: "GitHub" })).toHaveAttribute("href", "https://github.com/thepeternemec/rarebird");
    for (const [label, url] of Object.entries(PROFILES)) {
      await expect(community.getByRole("link", { name: label, exact: true })).toHaveAttribute("href", url);
    }
    const destinations = await footer.locator("a").evaluateAll(nodes => nodes.map(a => a.getAttribute("href")!));
    expect(new Set(destinations).size).toBe(destinations.length);
    for (const url of destinations.filter(url => url.startsWith("/"))) {
      expect(INDEXABLE_PATHS).toContain(new URL(url, "https://www.rarebird.network").pathname);
    }
    await expectNoHorizontalOverflow(page);
  }
  expect(api.evaluations).toBe(0);
  expect(api.blockedWrites).toEqual([]);
});

test("the footer opens the selected venue and the explanation on the home page", async ({ page, api }) => {
  await page.goto("/app");
  const footer = page.locator("footer.rb-site-footer");
  for (const name of ["Hyperliquid", "Polymarket"]) {
    await footer.getByRole("link", { name, exact: true }).click();
    const group = page.getByRole("group", { name: "Venue filter" });
    await expect(group.getByRole("button", { name, exact: true })).toHaveAttribute("aria-pressed", "true");
  }
  await footer.getByRole("link", { name: "How it works" }).click();
  await expect(page.locator("#prediction-engine")).toBeInViewport();
  expect(api.evaluations).toBe(0);
  expect(api.blockedWrites).toEqual([]);
});

test("phone market tabs stay reachable and clear the watchlist and legal links", async ({ page, api }) => {
  test.skip((page.viewportSize()?.width ?? 0) > 680, "The bottom navigation is for phones.");
  await page.goto("/app/crypto");
  const tabs = page.getByRole("navigation", { name: "Rarebird workspace" });
  await expect(tabs.getByRole("link")).toHaveCount(4);
  await expect(tabs.getByRole("link", { name: "Crypto" })).toHaveAttribute("aria-current", "page");
  const tapTargets = page.locator(".rb-app-nav a:visible, .asset-tools button:visible, .rb-site-footer a");
  const small = await tapTargets.evaluateAll(links => links.filter(a => a.getBoundingClientRect().width < 44 || a.getBoundingClientRect().height < 44)
    .map(a => a.outerHTML.slice(0, 100)));
  expect(small).toEqual([]);
  await page.getByRole("button", { name: "Watchlist", exact: true }).tap();
  await expect(page.locator("#tw-asset-sheet")).toBeVisible();
  await expect(tabs).toBeHidden();
  await page.locator("#tw-asset-sheet").getByRole("button", { name: "Close asset list" }).tap();
  await expect(tabs).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const map = page.locator(".rb-site-footer").getByRole("link", { name: "Site map" });
  await expect(map).toBeInViewport({ ratio: 1 });
  const box = (await map.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual((await tabs.boundingBox())!.y);
  await tabs.getByRole("link", { name: "Prediction markets" }).tap();
  await expect(page).toHaveURL(/\/app\/markets$/);
  await page.getByRole("button", { name: "Open navigation menu" }).tap();
  const menu = page.getByRole("dialog", { name: "Navigation" });
  for (const venue of ["Hyperliquid", "Polymarket"]) {
    await expect(menu.getByRole("link", { name: venue })).toHaveAttribute("href", "/app/markets?venue=" + venue.toLowerCase());
  }
  await menu.getByRole("link", { name: "Hyperliquid" }).tap();
  await expect(page.getByRole("group", { name: "Venue filter" }).getByRole("button", { name: "Hyperliquid" }))
    .toHaveAttribute("aria-pressed", "true");
  await expectNoHorizontalOverflow(page);
  expect(api.evaluations).toBe(0);
  expect(api.blockedWrites).toEqual([]);
});

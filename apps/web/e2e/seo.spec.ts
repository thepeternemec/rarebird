import { test, expect } from "@playwright/test";
import { INDEXABLE_PATHS, SITE_ORIGIN } from "../lib/seo";

test.use({ javaScriptEnabled: false });

test("public pages expose canonical metadata and brand identity in server HTML", async ({ page }) => {
  test.setTimeout(90000);
  const titles = new Set<string>();
  for (const path of INDEXABLE_PATHS) await test.step(path, async () => {
    const response = await page.goto(path, { waitUntil: "domcontentloaded" });
    expect(response?.status(), path).toBe(200);
    expect(new URL(page.url()).pathname, "sitemap pages must not redirect").toBe(path);
    const canonical = new URL(path, SITE_ORIGIN).href;
    const canonicalTag = page.locator('head link[rel="canonical"]');
    await expect(canonicalTag).toHaveAttribute("href", /^https:\/\/www\.rarebird\.network/);
    expect(new URL((await canonicalTag.getAttribute("href"))!).href).toBe(canonical);
    expect(new URL((await page.locator('meta[property="og:url"]').getAttribute("content"))!).href).toBe(canonical);
    const title = await page.title();
    expect(title).toContain("Rarebird");
    expect(titles.has(title), `unique title for ${path}`).toBe(false); titles.add(title);
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", title);
    await expect(page.locator('meta[name="twitter:title"]')).toHaveAttribute("content", title);
    const description = await page.locator('meta[name="description"]').getAttribute("content");
    expect(description?.length).toBeGreaterThan(45);
    await expect(page.locator('meta[property="og:description"]')).toHaveAttribute("content", description!);
    const directives = page.locator('meta[name="robots"]');
    if (await directives.count()) expect(await directives.getAttribute("content")).not.toMatch(/noindex/);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /^https:\/\/www\.rarebird\.network\//);
    const schema = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!);
    expect(schema["@graph"].map((node: { "@type": string }) => node["@type"])).toEqual(["Organization", "WebSite"]);
    expect(schema["@graph"][1].url).toBe(SITE_ORIGIN);
  });
});

test("discovery files list successful canonical pages and keep API/auth flows out of search", async ({ request }) => {
  const sitemap = await request.get("/sitemap.xml"); expect(sitemap.status()).toBe(200);
  const urls = [...(await sitemap.text()).matchAll(/<loc>(.*?)<\/loc>/g)].map(match => match[1]);
  expect(urls).toEqual(INDEXABLE_PATHS.map(path => new URL(path, SITE_ORIGIN).href));
  expect(new Set(urls).size).toBe(urls.length);
  expect(urls).toContain(`${SITE_ORIGIN}/app`);
  expect(urls).toContain(`${SITE_ORIGIN}/app/markets`);
  expect(urls).toContain(`${SITE_ORIGIN}/sitemap`);
  expect(urls).not.toContain(`${SITE_ORIGIN}/tokens`);
  expect(urls.some(url => /[?#]/.test(url))).toBe(false);
  expect(urls).not.toContain(`${SITE_ORIGIN}/app/engine`);
  expect(urls).toContain(`${SITE_ORIGIN}/docs/intelligence`);
  expect(urls).toContain(`${SITE_ORIGIN}/legal/privacy`);
  const robots = await request.get("/robots.txt"); expect(robots.status()).toBe(200);
  const text = await robots.text();
  expect(text).toContain("Allow: /"); expect(text).toContain("Disallow: /api/"); expect(text).toContain("Disallow: /auth/");
  expect(text).toContain(`Sitemap: ${SITE_ORIGIN}/sitemap.xml`);
  expect(text).not.toMatch(/Disallow: \/(?:_next|sign-in|account)/);
  const auth = await request.get("/auth/session");
  expect(auth.status()).toBe(503);
  expect((await auth.json()).error.code).toBe("authentication_disabled");
});

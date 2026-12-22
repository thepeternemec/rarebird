import { test, expect } from "./fixtures";
import { expectNoHorizontalOverflow, expectReadable, expectWithinViewportX } from "./assertions";

test("the guide explains a signal before offering developer links", async ({ page, api }) => {
  await page.goto("/docs");
  const article = page.locator("#docs-content");
  await expect(page.getByRole("heading", { name: "How Rarebird works" })).toBeVisible();
  await expect(article.locator("ol > li h3")).toHaveText(["Open the story", "Compare the timing", "Read the market rules"]);
  await expect(article.getByRole("link", { name: "Connect an agent" })).toHaveAttribute("href", "/docs/quickstart");
  await expect(article.getByRole("link", { name: "API reference" })).toHaveAttribute("href", "/docs/connect#first-rest-requests");
  await expect(article.locator("pre, code")).toHaveCount(0);
  expect(api.reads).toEqual([]);
  await expectNoHorizontalOverflow(page);
});

test("docs sidebar changes pages without reloading or returning to the hero", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) <= 850, "The persistent left rail is a desktop interaction.");
  await page.goto("/docs/quickstart");
  // Start partway through the article, even when the compact setup is already in view.
  await page.getByRole("heading", { name: "Choose your assistant", exact: true }).evaluate(el => el.scrollIntoView({ block: "start" }));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(400);

  const documentRequests: string[] = [];
  page.on("request", request => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documentRequests.push(request.url());
  });
  const sidebar = page.getByRole("navigation", { name: "Documentation", exact: true });
  const expectArticleStart = async () => {
    // Landing at the first section stays correct even if the cover height changes.
    await expect(page.locator("#docs-content h2").first()).toBeInViewport({ ratio: 1 });
    await expect.poll(() => page.evaluate(() => {
      const header = document.querySelector(".rb-home-header")!.getBoundingClientRect();
      const reader = document.querySelector("#docs-reader")!.getBoundingClientRect();
      return Math.abs(reader.top - header.bottom);
    })).toBeLessThan(30);
  };
  for (const [label, path] of [["Get started", "/docs"], ["API & tool reference", "/docs/connect"]]) {
    await sidebar.getByRole("link", { name: label, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${path}#docs-reader$`));
    await expect(sidebar.getByRole("link", { name: label, exact: true })).toHaveAttribute("aria-current", "page");
    await expectArticleStart();
    await expect(sidebar.getByRole("link", { name: label, exact: true })).toBeInViewport();
  }
  await expect(page.getByRole("navigation", { name: "On this page", exact: true })).toContainText("Make your first REST request");
  await page.goBack();
  await expect(page).toHaveURL(/\/docs#docs-reader$/);
  await expect(sidebar.getByRole("link", { name: "Get started", exact: true })).toHaveAttribute("aria-current", "page");
  await expectArticleStart();
  expect(documentRequests, "Sidebar navigation and Back reuse the loaded document").toEqual([]);
});

// These tests exercise existing interactions with no models, notifications or paid POSTs.
test("landing links to prediction markets and explains the limits of a score", async ({ page }) => {
  await page.goto("/");
  const hero = page.locator("[data-page-hero]");
  await expect(hero.getByRole("link", { name: "Explore signals", exact: true })).toHaveAttribute("href", "/app");
  await expect(hero).toContainText("compare Polymarket and Kalshi odds side by side");
  await page.getByRole("button", { name: "Compare venues" }).click();
  await expect(page.getByRole("region", { name: "Questions worth watching.", exact: true })).toBeVisible();
  const question = page.locator("summary").filter({ hasText: "60¢" });
  await question.focus();
  await question.press("Enter");
  await expect(page.getByText(/TypeSafe AI evaluates/)).toBeVisible();
  await page.locator("#faq summary").filter({ hasText: "Kalshi" }).click();
  await expect(page.locator("#faq").getByText(/pairs supported outcomes automatically/)).toBeVisible();
  await expect(page.locator("#faq").getByText(/enter the Kalshi Yes price in cents/)).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("the chosen theme changes rendered surfaces and persists across reload and navigation", async ({ page }, testInfo) => {
  const initial = testInfo.project.use.colorScheme === "light" ? "light" : "dark";
  const next = initial === "light" ? "dark" : "light";
  const expectedCanvas = { dark: "rgb(9, 10, 13)", light: "rgb(247, 248, 251)" };
  const body = page.locator("body");
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", initial);
  await expect(body).toHaveCSS("background-color", expectedCanvas[initial]);
  const before = await body.evaluate(element => getComputedStyle(element).backgroundColor);
  let toggle = page.getByRole("button", { name: `Switch to ${next} theme`, exact: true });
  if (!await toggle.isVisible()) {
    await page.getByRole("button", { name: "Open navigation menu", exact: true }).click();
    toggle = page.getByRole("dialog").getByRole("button", { name: `Switch to ${next} theme`, exact: true });
  }
  await toggle.focus();
  await page.keyboard.press("Space");
  await expect(page.locator("html")).toHaveAttribute("data-theme", next);
  expect(await page.evaluate(() => localStorage.getItem("rarebird-theme"))).toBe(next);
  // Attribute changes do not guarantee that CSS transitions/painting have settled.
  // Retry the rendered surface, then require the exact destination palette, not an intermediate tint.
  await expect.poll(() => body.evaluate(element => getComputedStyle(element).backgroundColor), {
    message: "The choice changes an actual painted surface, not just an attribute/token",
  }).not.toBe(before);
  await expect(body).toHaveCSS("background-color", expectedCanvas[next]);
  if (await page.getByRole("dialog").isVisible()) await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", next);
  await expect(body).toHaveCSS("background-color", expectedCanvas[next]);
  await page.goto("/pricing");
  await expect(page.locator("html")).toHaveAttribute("data-theme", next);
  await expect(body).toHaveCSS("background-color", expectedCanvas[next]);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("$3.99 a month in 2027.");
  await expectNoHorizontalOverflow(page);
});

for (const navigationPath of ["/", "/docs", "/app/stocks", "/app/crypto"]) {
test(`desktop navigation dropdown is keyboard reachable and Escape restores the trigger on ${navigationPath}`, async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) < 1000, "The desktop dropdown is replaced by a native modal on mobile.");
  await page.goto(navigationPath);
  const nav = page.getByRole("navigation", { name: "Main navigation", exact: true });
  await expect(nav.getByRole("button", { name: "Product", exact: true })).toHaveCount(0);
  if (navigationPath.startsWith("/app/")) {
    // The app keeps developer links in its menu so the search field stays accessible.
    const trigger = nav.getByRole("button", { name: "Open navigation menu" });
    await trigger.focus();
    await page.keyboard.press("Enter");
    const menu = page.getByRole("dialog", { name: "Navigation" });
    await expect(menu.getByRole("link", { name: /^Connect your agent/ })).toHaveAttribute("href", "/docs/quickstart");
    await expect(menu.getByRole("link", { name: /^Docs / })).toHaveAttribute("href", "/docs");
    await expect(nav.getByRole("link", { name: "Open app" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await expect(menu).toBeHidden();
    await expectNoHorizontalOverflow(page);
    return;
  }
  if (navigationPath === "/") {
    await expect(nav.getByRole("link", { name: "Signal feed" })).toHaveAttribute("href", "#openings");
    await expect(nav.getByRole("link", { name: "How it works" })).toHaveAttribute("href", "#prediction-engine");
    await expect(nav.getByRole("link", { name: "Pricing" })).toHaveAttribute("href", "#pricing");
    await expect(nav.getByRole("link", { name: "Docs" })).toHaveAttribute("href", "/docs");
    await expect(nav.getByRole("link", { name: "Open app" })).toHaveAttribute("href", "/app");
  } else {
    const developers = nav.getByRole("button", { name: "Developers", exact: true });
    await developers.focus();
    await page.keyboard.press("Enter");
    await expect(developers).toHaveAttribute("aria-expanded", "true");
    const panelId = await developers.getAttribute("aria-controls");
    const panel = page.locator(`[id='${panelId}']`);
    await expect(panel.getByRole("link", { name: /Connect your agent/ })).toHaveAttribute("href", "/docs/quickstart");
    await expect(panel.getByRole("link", { name: /Documentation/ })).toHaveAttribute("href", "/docs");
    await expect(nav.locator(".rb-home-nav-links > a").filter({hasText:/^(Prediction engine|How it works|Stocks|Crypto|Source code|Jev API|Service status)$/})).toHaveCount(0);
    await expect(panel.getByRole("link", { name: /^(Prediction engine|How it works|Stocks|Crypto|Source code|Jev API|Service status)(?:\s|$)/, includeHidden: true })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "Rarebird on GitHub", exact: true, includeHidden: true })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "Open app", exact: true })).toHaveAttribute("href", "/app");
    await expect(nav.getByRole("link", { name: "Docs", exact: true })).toHaveAttribute("href", "/docs");
    await page.keyboard.press("Tab");
    expect(await panel.evaluate(element => element.contains(document.activeElement))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(developers).toHaveAttribute("aria-expanded", "false");
    await expect(developers).toBeFocused();
    await expect(panel).toBeHidden();
  }
  const markets = nav.getByRole("button", { name: "Markets", exact: true });
  await markets.click();
  await expect(markets).toHaveAttribute("aria-expanded", "true");
  for (const [label, path] of [["Crypto","/app/crypto"],["Stocks","/app/stocks"],["Prediction markets","/app/markets"]]) {
    await expect(nav.getByRole("link", {name:new RegExp("^"+label)})).toHaveAttribute("href",path);
  }
  await page.keyboard.press("Escape");
  await expect(markets).toBeFocused();
  await expect(markets).toHaveAttribute("aria-expanded", "false");
  await expectNoHorizontalOverflow(page);
});

test(`mobile navigation is a real keyboard-trapped dialog with Escape, scroll lock and focus return on ${navigationPath}`, async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) >= 1000, "Mobile dialog interaction is covered at both 390px and 320px.");
  await page.goto(navigationPath);
  const trigger = page.getByRole("button", { name: "Open navigation menu", exact: true });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Navigation", exact: true });
  await expect(dialog).toBeVisible();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("body")).toHaveCSS("overflow", "hidden");
  await expect(dialog.getByRole("button", { name: "Close navigation menu", exact: true })).toBeFocused();
  await expectWithinViewportX(dialog);
  if (!navigationPath.startsWith("/app/")) {
    await expect(dialog.getByRole("link", { name: /^Crypto / })).toHaveAttribute("href", "/app/crypto");
    await expect(dialog.getByRole("link", { name: /^Stocks / })).toHaveAttribute("href", "/app/stocks");
  } else {
    await expect(dialog.getByRole("link", { name: /^(Prediction engine|How it works|Stocks|Crypto|Source code|Jev API)(?:\s|$)/, includeHidden: true })).toHaveCount(0);
  }
  await expect(dialog.getByRole("link", { name: /^Service status/ })).toHaveAttribute("href", "/status");
  await expect(dialog.getByRole("link", { name: /^Site map/ })).toHaveAttribute("href", "/sitemap");
  if (!navigationPath.startsWith("/app/")) {
    await expect(dialog.getByRole("link", { name: "Open app", exact: true })).toHaveAttribute("href", "/app");
    await expect(dialog.locator('a[href="/app"]')).toHaveCount(1);
  } else {
    await expect(dialog.getByRole("link", { name: "Open app", exact: true })).toHaveCount(0);
    await expect(dialog.locator('a[href="/app"]')).toHaveCount(0);
  }
  // Traverse more controls than the dialog contains; native modality must never leak focus behind it.
  const count = await dialog.locator("a[href], button").count();
  for (let index = 0; index < count + 2; index++) {
    await page.keyboard.press("Tab");
    expect(await dialog.evaluate(element => element.contains(document.activeElement)), `Focus remains in the modal after Tab ${index + 1}`).toBe(true);
  }
  await page.keyboard.press("Shift+Tab");
  expect(await dialog.evaluate(element => element.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(trigger).toBeFocused();
  await expect(page.locator("body")).not.toHaveCSS("overflow", "hidden");
  await expectNoHorizontalOverflow(page);
});

}

test("planned per-request pricing is readable and cannot start checkout", async ({ page }) => {
  await page.goto("/pricing");
  await expect(page.locator(".rb-app-plans")).toContainText("Billing is not enabled");
  await expect(page.locator(".rb-app-plans")).toContainText("Unlimited app usage");
  await expect(page.locator(".rb-app-plans")).toContainText("$3.99");
  await expect(page.locator(".rb-app-plans button")).toHaveCount(0);
  await expect(page.locator('a[href^="https://buy.stripe.com/"]')).toHaveCount(0);
  const agents = page.locator("#agents");
  const summary = agents.locator("summary");
  await expect(summary).toHaveText("Developer pricing");
  await expect(agents.locator(".rb-price-grid")).toBeHidden();
  await summary.press("Enter");
  await expect(agents.locator(".rb-price-grid")).toBeVisible();
  for (const [price, example] of [["$0.0005", "$0.50 per 1,000 requests"], ["$0.004", "$4.00 per 1,000 requests"]]) {
    const card = agents.locator(".rb-price-card").filter({ hasText: price });
    await expect(card).toContainText(example);
    await expectReadable(card.getByRole("heading"));
    await expectWithinViewportX(card);
  }
  await expect(agents).toContainText("planned rates, not active charges");
  await expect(agents.locator("button")).toHaveCount(0);
  await summary.click();
  await expect(agents.locator(".rb-price-grid")).toBeHidden();
  const question = page.getByText("Can I subscribe now?", { exact: true });
  await question.focus(); await page.keyboard.press("Enter");
  await expect(page.locator("details[open]")).toContainText("does not start a subscription");
  await expectNoHorizontalOverflow(page);
});

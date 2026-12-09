import { test, expect } from "./fixtures";
import { attentionFixture } from "./attention-fixtures";
import { expectNoHorizontalOverflow, expectReadable, expectWithinViewportX } from "./assertions";

test("docs sidebar changes pages without reloading or returning to the hero", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) <= 850, "The persistent left rail is a desktop interaction.");
  await page.goto("/docs/quickstart");
  await page.getByRole("heading", { name: "Choose your assistant", exact: true }).scrollIntoViewIfNeeded();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(400);

  const documentRequests: string[] = [];
  page.on("request", request => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documentRequests.push(request.url());
  });
  const sidebar = page.getByRole("navigation", { name: "Documentation", exact: true });
  for (const [label, path] of [["Get started", "/docs"], ["API & tool reference", "/docs/connect"]]) {
    await sidebar.getByRole("link", { name: label, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(sidebar.getByRole("link", { name: label, exact: true })).toHaveAttribute("aria-current", "page");
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(400);
    await expect(sidebar.getByRole("link", { name: label, exact: true })).toBeInViewport();
  }
  await expect(page.getByRole("navigation", { name: "On this page", exact: true })).toContainText("Make your first REST request");
  await page.goBack();
  await expect(page).toHaveURL(/\/docs$/);
  await expect(sidebar.getByRole("link", { name: "Get started", exact: true })).toHaveAttribute("aria-current", "page");
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(400);
  expect(documentRequests, "Sidebar navigation and Back reuse the loaded document").toEqual([]);
});

// These tests exercise existing interactions with no models, notifications or paid POSTs.
test("landing leads with live attention and evidence instead of chat", async ({ page, api }) => {
  const fixture = attentionFixture();
  fixture.ranking.push({ ...attentionFixture("crypto").ranking[0]!, id: "TEST_ONLY_crypto" });
  await page.route("**/api/{v2,public/snapshots}/attention?**", route => route.fulfill({ json: fixture }));
  await page.goto("/");
  const hero = page.locator("[data-page-hero]");
  await expect(hero.getByRole("heading", { level: 1 })).toContainText("TypeSafe AI for markets.");
  await expect(hero.getByRole("heading", { level: 1 })).toContainText("Know what deserves attention.");
  await expect(hero).toContainText("Stocks + crypto for people and agents");
  await expect(page.locator("#attention-process-title")).toContainText("TypeSafe AI.");
  await expect(page.locator("#attention-process-title")).toContainText("Market and news, together.");
  await expect(hero).toContainText("No price forecasts");
  await expect(hero.getByRole("link", { name: "Explore market attention", exact: true })).toHaveAttribute("href", "/app/stocks");
  await expect(hero.getByRole("link", { name: "Connect your agent", exact: true })).toHaveAttribute("href", "/docs/quickstart");
  const preview = page.getByRole("region", { name: "Market attention. In motion.", exact: true });
  await expect(preview).toContainText("TEST ONLY measured move");
  await expect(preview).not.toContainText("TEST ONLY fresh market");
  await expect(preview).not.toContainText("TEST ONLY a corrected report");
  await expect(preview.getByRole("link", { name: /TEST ONLY publisher/ }).first()).toHaveAttribute("href", "https://example.test/report");
  await expect(preview).toContainText("Partial coverage");
  await expect(preview).toContainText("Expires");
  await expect(preview.locator('[data-assessment-id="TEST_ONLY_assessment"]:not([aria-hidden="true"] *)')).toBeVisible();
  await expect(preview.locator('h3 a[href="/app/crypto?beat=b_06c91290de1c#asset-window"]:not([aria-hidden="true"] *)')).toHaveCount(1);
  await expect(page.getByRole("region", { name: "Ask Rarebird", exact: true })).toHaveCount(0);
  await expect(page.locator(".research-question-form")).toHaveCount(0);
  const question = page.locator("summary").filter({ hasText: "What can I use today?" });
  await question.focus(); await page.keyboard.press("Enter");
  const answer = question.locator("..").locator(".rb-page-faq-answer");
  await expect(answer).toContainText("Open a finding to inspect its evidence, assessment and expiry.");
  await expect(answer).not.toContainText("ASK RAREBIRD");
  await expect(answer.getByRole("link", { name: "crypto attention feeds", exact: true })).toHaveAttribute("href", "/app/crypto");
  await expect(page).toHaveTitle("Rarebird | Stock & Crypto Intelligence for AI Agents");
  expect(api.blockedWrites).toEqual([]); expect(api.evaluations).toBe(0);
  await expectNoHorizontalOverflow(page);
});

test("landing never displays expired or failed attention as current", async ({ page, api }) => {
  const fixture = attentionFixture(); fixture.ranking[0]!.expires_at = "2026-11-30T14:59:59Z";
  await page.route("**/api/{v2,public/snapshots}/attention?**", route => route.fulfill({ json: fixture }));
  await page.goto("/");
  const preview = page.getByRole("region", { name: "Market attention. In motion.", exact: true });
  await expect(preview.locator("[data-assessment-id]")).toHaveCount(0);
  await expect(preview).toContainText("not a quiet-market claim");
  await page.route("**/api/{v2,public/snapshots}/attention?**", route => route.fulfill({ status: 503, json: { error: "TEST ONLY outage" } }));
  await page.reload();
  await expect(preview).toContainText("Preview unavailable");
  await expect(preview.locator("[data-assessment-id]")).toHaveCount(0);
  expect(api.evaluations).toBe(0); expect(api.blockedWrites).toEqual([]);
});

test("the chosen theme changes rendered surfaces and persists across reload and navigation", async ({ page }, testInfo) => {
  const initial = testInfo.project.use.colorScheme === "light" ? "light" : "dark";
  const next = initial === "light" ? "dark" : "light";
  const expectedCanvas = { dark: "rgb(33, 33, 33)", light: "rgb(250, 250, 250)" };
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
  await expect(page.getByRole("heading", { name: "Rarebird Pro", exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

for (const navigationPath of ["/", "/app/stocks", "/app/crypto"]) {
test(`desktop navigation dropdown is keyboard reachable and Escape restores the trigger on ${navigationPath}`, async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) < 1000, "The desktop dropdown is replaced by a native modal on mobile.");
  await page.goto(navigationPath);
  const nav = page.getByRole("navigation", { name: "Main navigation", exact: true });
  await expect(nav.getByRole("button", { name: "Product", exact: true })).toHaveCount(0);
  const developers = nav.getByRole("button", { name: "Developers", exact: true });
  await developers.focus();
  await page.keyboard.press("Enter");
  await expect(developers).toHaveAttribute("aria-expanded", "true");
  const panelId = await developers.getAttribute("aria-controls");
  const panel = page.locator(`[id='${panelId}']`);
  await expect(panel.getByRole("link", { name: /Connect your agent/ })).toHaveAttribute("href", "/docs/quickstart");
  await expect(panel.getByRole("link", { name: /Documentation/ })).toHaveAttribute("href", "/docs");
  await expect(nav.getByRole("link", { name: /^(Prediction engine|How it works|Stocks|Crypto|Source code|Jev API|Service status)(?:\s|$)/, includeHidden: true })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "Rarebird on GitHub", exact: true, includeHidden: true })).toHaveCount(0);
  await expect(nav.locator(".rb-home-nav-actions").getByRole("link", { name: "Open app", exact: true })).toHaveAttribute("href", "/app");
  await page.keyboard.press("Tab");
  expect(await panel.evaluate(element => element.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(developers).toHaveAttribute("aria-expanded", "false");
  await expect(developers).toBeFocused();
  await expect(panel).toBeHidden();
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
  await expect(dialog.getByRole("link", { name: /^(Prediction engine|How it works|Stocks|Crypto|Source code|Jev API|Service status)(?:\s|$)/, includeHidden: true })).toHaveCount(0);
  await expect(dialog.getByRole("link", { name: "Open app", exact: true })).toHaveAttribute("href", "/app");
  await expect(dialog.locator('a[href="/app"]')).toHaveCount(1);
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

test("workflow roving tabs, wrapping arrows, Home/End and step buttons work without submitting requests", async ({ page }) => {
  await page.goto("/");
  const tabs = page.getByRole("tablist", { name: "Example workflows", exact: true });
  const predict = tabs.getByRole("tab", { name: "Market screening", exact: true });
  const research = tabs.getByRole("tab", { name: "Market research", exact: true });
  const connect = tabs.getByRole("tab", { name: "Agent workflow", exact: true });
  const panel = page.getByRole("tabpanel");
  await expect(predict).toHaveAttribute("aria-selected", "true");
  await expect(panel.getByRole("button", { name: "Step 3 of 5: Score attention — the TypeSafe AI engine hub", exact: true })).toHaveAttribute("aria-pressed", "true");
  await predict.focus();
  await page.keyboard.press("ArrowRight");
  await expect(research).toBeFocused();
  await expect(research).toHaveAttribute("aria-selected", "true");
  await expect(research).toHaveAttribute("tabindex", "0");
  await expect(predict).toHaveAttribute("tabindex", "-1");
  await expect(panel).toHaveAttribute("aria-labelledby", await research.getAttribute("id") as string);
  await expect(panel.getByRole("button", { name: "Step 3 of 5: Read assessments — the TypeSafe AI engine hub", exact: true })).toHaveAttribute("aria-pressed", "true");
  await research.press("End");
  await expect(connect).toBeFocused();
  await expect(connect).toHaveAttribute("aria-selected", "true");
  await expect(panel).toContainText("rarebird_attention");
  await expect(panel).toContainText("GET /api/v3/attention");
  const step = panel.getByRole("button", { name: "Step 1 of 5: Connect your agent", exact: true });
  await step.focus();
  await page.keyboard.press("Space");
  await expect(step).toHaveAttribute("aria-pressed", "true");
  await expect(panel.locator("[aria-live='polite']")).toContainText("Connect the remote MCP server");
  await connect.focus();
  await page.keyboard.press("Home");
  await expect(predict).toBeFocused();
  await expect(predict).toHaveAttribute("aria-selected", "true");
  await expect(panel.getByRole("button", { name: "Step 3 of 5: Score attention — the TypeSafe AI engine hub", exact: true })).toHaveAttribute("aria-pressed", "true");
  await predict.press("ArrowLeft");
  await expect(connect).toBeFocused();
  await connect.press("ArrowRight");
  await expect(predict).toBeFocused();
  await research.focus();
  await page.keyboard.press("Space");
  await expect(research).toHaveAttribute("aria-selected", "true");
  await expect(panel.getByRole("link", { name: "Explore the markets", exact: true })).toHaveAttribute("href", "/app/stocks");
  await expect(panel).toContainText("Illustrative workflow, not live market data");
  await expectWithinViewportX(panel);
  await expectNoHorizontalOverflow(page);
});

test("pricing remains legible on its real dark/light card backgrounds and distinguishes planned checkout", async ({ page }) => {
  await page.goto("/pricing");
  const early = page.getByRole("article", { name: "Early access", exact: true });
  const pro = page.getByRole("article", { name: "Rarebird Pro", exact: true });
  const currentPrice = early.getByText("$0", { exact: true });
  const plannedPrice = pro.getByText("$8.99", { exact: true });
  await expect(currentPrice).toBeVisible();
  await expect(plannedPrice).toBeVisible();
  await expect(early).toContainText("December 31, 2026");
  await expect(early.getByRole("link", { name: "Open the app", exact: true })).toHaveAttribute("href", "/app/stocks");
  await expect(pro.getByRole("button")).toHaveCount(0);
  const note = pro.getByText("Paid membership checkout is not available yet.", { exact: true });
  await expectReadable(currentPrice);
  await expectReadable(plannedPrice);
  await expectReadable(pro.getByText("USD / month", { exact: true }));
  await expectReadable(pro.getByText("Planned price after early access.", { exact: true }));
  await expectReadable(note);
  await expectReadable(early.getByText("App and agent free through December 31, 2026.", { exact: true }));
  await expectWithinViewportX(early);
  await expectWithinViewportX(pro);
  const agentRates = page.locator("#agents");
  const empty = agentRates.getByRole("article", { name: "Check for new evidence", exact: true });
  const evidence = agentRates.getByRole("article", { name: "Receive useful evidence", exact: true });
  for (const [card, price, example] of [[empty, "$0.0005", "$0.50 per 1,000 requests"], [evidence, "$0.004", "$4.00 per 1,000 requests"]] as const) {
    await expect(card).toContainText(example);
    await expectReadable(card.getByText(price, { exact: true }));
    await expectWithinViewportX(card);
  }
  await expect(agentRates).toContainText("$0.85");
  await expect(agentRates).toContainText("MCP tool calls are not metered today");
  await expect(agentRates).toContainText("$6 in usage credit");
  await expect(agentRates.getByRole("link", { name: "REST trial details", exact: true })).toHaveAttribute("href", "/keys");
  const question = page.locator("summary").filter({ hasText: "Are Jev model credits included?" });
  await question.focus();
  await page.keyboard.press("Enter");
  const answer = question.locator("..").locator(".rb-page-faq-answer");
  await expect(answer).toContainText("separate TypeSafe provider credits");
  await expectReadable(answer);
  await expectNoHorizontalOverflow(page);
});

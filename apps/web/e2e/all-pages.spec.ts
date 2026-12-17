import { test, expect } from "./fixtures";
import { expectNoHorizontalOverflow, expectReadable } from "./assertions";

// Every real public route, not just one token or one screenshot per page family.
const PUBLIC_ROUTES = [
  "/", "/docs", "/docs/quickstart", "/docs/connect", "/docs/data", "/docs/intelligence", "/docs/try",
  "/pricing", "/for-agents", "/connect", "/keys", "/llms", "/faq", "/status", "/market-checks", "/legal/terms", "/legal/cookies",
];

for (const path of PUBLIC_ROUTES) {
  test(`${path} uses the actual landing composition at this width and theme`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator("main")).toHaveCount(1);
    await expect(page.locator('main[data-page-design="enterprise"]')).toHaveCount(1);
    await expect(page.locator("h1")).toHaveCount(1);
    const title = page.locator("[data-page-hero] h1");
    await expect(title).toBeVisible();
    if (path === "/") {
      await expectReadable(title, { minFontSize: 36 });
    } else await expect(title).toHaveCSS("font-size", page.viewportSize()!.width >= 1000 ? "56px" : "40px");
    await expect(title).toHaveCSS("font-weight", "500");
    expect(await title.evaluate(element => getComputedStyle(element).fontFamily)).toContain("Geist");
    await expect(page.locator(".intro-grid,.intro-visual,.page-head,.docs-head,.docs-path-card,.rb-agent-flow,.rb-signal-tiles")).toHaveCount(0);
    const sectionTitles = page.locator(".rb-section-heading h2");
    if (await sectionTitles.count()) await expect(sectionTitles.first()).toHaveCSS("font-size", page.viewportSize()!.width >= 1000 ? "48px" : "36px");
    const controls = await page.locator("main .rb-page-button").evaluateAll(elements => elements.filter(element => element.getClientRects().length > 0).map(element => ({
      text: element.textContent, size: getComputedStyle(element).fontSize, height: element.getBoundingClientRect().height,
    })));
    for (const control of controls) {
      expect(control.size, `${path}: ${control.text} uses the shared control type`).toBe("14px");
      expect(control.height, `${path}: ${control.text} is a usable target`).toBeGreaterThanOrEqual(44);
    }
    const surface = page.locator(".rb-inset-panel,.rb-feature-card").first();
    if (await surface.count()) expect(await surface.evaluate(element => getComputedStyle(element).boxShadow)).toContain("inset");
    await expectReadable(title);
    await expectNoHorizontalOverflow(page);
    expect(errors).toEqual([]);
  });
}

async function mockClipboard(page: import("@playwright/test").Page) {
  await page.addInitScript(() => {
    const writes: string[] = [];
    Object.defineProperty(window, "__testClipboardWrites", { value: writes });
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (text: string) => { writes.push(text); } } });
  });
}

test("docs assistant tabs wrap with keyboard and copy the exact selected configuration", async ({ page, api }) => {
  await mockClipboard(page);
  await page.goto("/docs/quickstart");
  const tabs = page.getByRole("tablist", { name: "Choose your AI assistant", exact: true });
  await expect(tabs.getByRole("tab")).toHaveCount(5);
  await tabs.getByRole("tab", { name: "Claude", exact: true }).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(tabs.getByRole("tab", { name: "Other", exact: true })).toBeFocused();
  await expect(tabs.getByRole("tab", { name: "Other", exact: true })).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Home");
  await expect(tabs.getByRole("tab", { name: "Claude", exact: true })).toBeFocused();
  await tabs.getByRole("tab", { name: "Codex", exact: true }).click();
  const command = page.getByRole("button", { name: "Copy command", exact: true });
  await command.focus();
  await page.keyboard.press("Space");
  await expect(command.getByRole("status")).toHaveText("Copied");
  const writes = await page.evaluate(() => (window as unknown as { __testClipboardWrites: string[] }).__testClipboardWrites);
  expect(writes).toEqual(["codex mcp add rarebird --url https://www.rarebird.network/api/mcp"]);
  expect(api.reads).toEqual([]);
  await expectNoHorizontalOverflow(page);
});

test("docs navigation closes with Escape and technical deep links remain accessible", async ({ page }) => {
  await page.goto("/docs");
  const toggle = page.locator(".docs-nav-toggle");
  if (page.viewportSize()!.width < 851) {
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.focus();
    await page.keyboard.press("Space");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    const nav = page.getByRole("navigation", { name: "Documentation", exact: true });
    await nav.getByRole("link", { name: "Connect your agent", exact: true }).focus();
    await page.keyboard.press("Escape");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toBeFocused();
  }
  await page.goto("/docs/connect#jev-predictions");
  const anchor = page.locator('[id="jev-predictions"]');
  await expect(anchor).toBeVisible();
  expect(await anchor.evaluate(element => {
    let parent = element.parentElement;
    while (parent) { if (parent instanceof HTMLDetailsElement && !parent.open) return false; parent = parent.parentElement; }
    return true;
  })).toBe(true);
  await expectNoHorizontalOverflow(page);
});

test("connection methods use keyboard tabs and scrollable, copyable real code", async ({ page, api }) => {
  await mockClipboard(page);
  await page.goto("/connect");
  const tabs = page.getByRole("tablist", { name: "Connection method", exact: true });
  const mcp = tabs.getByRole("tab", { name: "MCP for assistants", exact: true });
  await mcp.focus();
  await page.keyboard.press("ArrowRight");
  const rest = tabs.getByRole("tab", { name: "REST API for developers", exact: true });
  await expect(rest).toBeFocused();
  await expect(rest).toHaveAttribute("aria-selected", "true");
  const code = page.getByRole("region", { name: "REST API for developers code example", exact: true });
  await expect(code).toHaveAttribute("tabindex", "0");
  await expect(code).toContainText("b_bb964843350e");
  await page.getByRole("button", { name: "Copy code example", exact: true }).click();
  const writes = await page.evaluate(() => (window as unknown as { __testClipboardWrites: string[] }).__testClipboardWrites);
  expect(writes).toHaveLength(1);
  expect(writes[0]).toContain('curl -s "https://www.rarebird.network/api/v3/search?query=nvidia"');
  await rest.focus();
  await page.keyboard.press("End");
  await expect(tabs.getByRole("tab", { name: "Tool calling", exact: true })).toBeFocused();
  expect(api.reads).toEqual([]);
  await expectNoHorizontalOverflow(page);
});

test("agent explorer waits for an explicit GET and preserves unavailable HTTP bodies", async ({ page, api }) => {
  let requests = 0;
  await page.route("**/api/v3/attention*", async route => {
    expect(route.request().method()).toBe("GET");
    requests++;
    await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "fixture_provider_unavailable", detail: "TEST ONLY: no fresh source, no estimate." }) });
  });
  await page.goto("/for-agents#tool-explorer");
  expect(requests).toBe(0);
  expect(api.reads).toEqual([]);
  await page.getByRole("button", { name: "Run REST sample", exact: true }).click();
  await expect(page.locator(".rb-agent-http")).toHaveText("HTTP 503");
  await expect(page.getByRole("region", { name: "Live response body", exact: true })).toContainText("fixture_provider_unavailable");
  await expect(page.locator(".rb-agent-request-status")).toContainText("an unavailable response is not a successful result");
  expect(requests).toBe(1);
  await expectNoHorizontalOverflow(page);
});

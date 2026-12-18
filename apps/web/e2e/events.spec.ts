import { test, expect, AAPL } from "./fixtures";
import { eventFixture, EVENT_APPLE, EVENT_BITCOIN } from "./event-fixtures";
import { expectNoHorizontalOverflow } from "./assertions";
test("app entry and legacy topic link open one asset window with no event stream", async ({ page, api }) => {
  await page.goto("/app"); await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByRole("heading", { level: 1, name: "What deserves an opening?" })).toBeVisible();
  await expect(page.locator(".ef-event,.ae-headline")).toHaveCount(0);
  await page.goto(`/app?topic=${EVENT_BITCOIN}`);
  await expect(page).toHaveURL(new RegExp(`/app/crypto\\?beat=${EVENT_BITCOIN}`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Bitcoin");
  expect(api.evaluations).toBe(0);
});
for (const state of ["pending", "failed"] as const) test.describe(`${state} scoring`, () => {
  test.use({ scenario: { events: state } });
  test("missing judgments stay null and source reporting remains in view", async ({ page, api }) => {
    await page.goto(`/app/stocks?beat=${AAPL.beat_id}`);
    await expect(page.locator(".tw-inspector")).toContainText("Not scored");
    await expect(page.locator(".tw-inspector")).not.toContainText("0.0%");
    await expect(page.locator(".tw-headline").first()).toBeVisible();
    expect(api.evaluations).toBe(0);
    await expectNoHorizontalOverflow(page);
  });
});
for (const state of ["not_configured", "empty", "unavailable", "http_error"] as const) test.describe(state, () => {
  test.use({ scenario: { events: state } });
  test("raw news does not depend on completed semantic scoring", async ({ page }) => {
    await page.goto(`/app/stocks?beat=${AAPL.beat_id}`);
    await expect(page.locator(".tw-news")).toContainText("Cupertino's iPhone maker launches a new product");
    await expect(page.locator(".tw-inspector")).toContainText("Not scored");
    await expectNoHorizontalOverflow(page);
  });
});
test("scores and metadata are available without opening a disclosure", async ({ page, api }) => {
  await page.goto(`/app/stocks?beat=${AAPL.beat_id}`);
  const inspector = page.getByRole("complementary", { name: "Selected report data and metadata", exact: true });
  for (const text of ["97.3%", "81.2%", "94.6%", "12.3%", "TEST-ONLY-mapping-request", "TEST-ONLY-pair-request", "Published", "Collected", "Scored"]) await expect(inspector).toContainText(text);
  await expect(inspector.locator("details")).toHaveCount(0);
  await expect(inspector.getByRole("link", { name: "Read original report", exact: true })).toHaveAttribute("href", "https://example.com/test-only-original");
  expect(api.evaluations).toBe(0);
});
test("repeated original reports from separate stored groups appear once", async ({ page }) => {
  const flow = eventFixture();
  const original = flow.events[0]!;
  flow.events.push({ ...original, event_id: "old-duplicate-group", reports: original.reports.map(row => ({ ...row, report_id: row.report_id + "-duplicate" })) });
  await page.route("**/api/{v2,public/snapshots}/events?*", route => route.fulfill({ json: flow }));
  await page.goto(`/app/stocks?beat=${EVENT_APPLE}`);
  await expect(page.locator(".tw-headline").filter({ hasText: original.title })).toHaveCount(1);
  await expect(page.locator(".tw-inspector")).toContainText("97.3%");
});
test("excluded asset mappings do not lend another report their probabilities", async ({ page }) => {
  const flow = eventFixture();
  flow.events[0]!.reports[0]!.topics[0] = { ...flow.events[0]!.reports[0]!.topics[0]!, identity_probability: .01 };
  await page.route("**/api/{v2,public/snapshots}/events?*", route => route.fulfill({ json: flow }));
  await page.goto(`/app/stocks?beat=${EVENT_APPLE}`);
  await expect(page.locator(".tw-headline").filter({ hasText: flow.events[0]!.reports[0]!.title })).toHaveCount(0);
  await expect(page.locator(".tw-inspector")).not.toContainText("1.0%");
});
test("failed scoring refresh preserves source evidence and reports the failure", async ({ page }) => {
  await page.goto(`/app/stocks?beat=${AAPL.beat_id}`);
  await expect(page.locator(".tw-inspector")).toContainText("97.3%");
  await page.route("**/api/{v2,public/snapshots}/events?*", route => route.fulfill({ status: 503, json: { error: "test-only" } }));
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(page.locator(".tw-processing")).toContainText("Scoring refresh unavailable");
  await expect(page.locator(".tw-news")).toContainText("Cupertino's iPhone maker launches a new product");
  await expectNoHorizontalOverflow(page);
});
test("earlier stored scores load alongside raw reporting without creating duplicate story rows", async ({ page, api }) => {
  await page.goto(`/app/stocks?beat=${AAPL.beat_id}`);
  const title = "TEST ONLY: Apple and Bitcoin payment service announcement";
  await expect(page.locator(".tw-headline").filter({ hasText: title })).toHaveCount(1);
  await page.getByRole("button", { name: "Load older", exact: true }).click();
  await expect.poll(() => api.reads.some(read => read.path.endsWith("/events") && new URLSearchParams(read.search).get("before") === "42")).toBe(true);
  await expect(page.locator(".tw-headline").filter({ hasText: title })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Load older", exact: true })).toHaveCount(0);
  expect(api.evaluations).toBe(0);
});

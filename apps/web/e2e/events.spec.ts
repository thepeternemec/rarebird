import { test, expect } from "./fixtures";
import { EVENT_APPLE, EVENT_AT, EVENT_BITCOIN, eventFixture } from "./event-fixtures";
import { expectNoHorizontalOverflow, expectReadable } from "./assertions";

test("event flow traces original sources, distinct model relationships and market provenance without inference", async ({ page, api }) => {
  await page.goto("/app");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Follow the event.Not the noise.");
  await expect(page.getByRole("navigation", { name: "Rarebird workspace", exact: true }).getByRole("link", { name: "Events", exact: true })).toHaveAttribute("aria-current", "page");
  const event = page.locator(".ef-event").first();
  await expect(event).toContainText("TEST ONLY: Apple and Bitcoin payment service announcement");
  await expect(event.locator(".ef-quick-scores")).toContainText("Same event 94.6%");
  await expect(event.locator(".ef-quick-scores")).toContainText("Duplicate 12.3%");
  const summary = event.locator("summary");
  await summary.focus(); await page.keyboard.press("Enter");
  await expect(event.locator("details")).toHaveAttribute("open", "");
  const mapping = event.getByRole("region", { name: "Apple mapping", exact: true }).first();
  await expect(mapping).toContainText("97.3%");
  await expect(mapping).toContainText("81.2%");
  await expect(mapping.locator(".ef-mapping-route")).toHaveText("Accepted by display policy");
  await expect(event.getByRole("region", { name: "Bitcoin mapping", exact: true }).locator(".ef-mapping-route")).toHaveText("Review mapping");
  await expect(event.locator(".ef-candidate-label")).toContainText("retrieval is not acceptance");
  await expect(mapping).toContainText("TEST-ONLY-model");
  await expect(mapping).toContainText("TEST-ONLY-mapping-request");
  await expect(mapping.locator(`time[datetime='${EVENT_AT}']`).first()).toContainText("UTC");
  await expect(mapping).toContainText("Market context at scoring · stale");
  await expect(mapping).toContainText("$123.45");
  await expect(event.getByRole("link", { name: "TEST ONLY: Apple and Bitcoin payment service announcement", exact: true })).toHaveAttribute("href", "https://example.com/test-only-original");
  const pair = event.getByRole("region", { name: "Report pair 1", exact: true });
  await expect(pair).toContainText("Same-event probability94.6%");
  await expect(pair).toContainText("Duplicate probability12.3%");
  await expect(pair).toContainText("TEST-ONLY-pair-model");
  await expect(pair).toContainText("TEST-ONLY-pair-request");
  await expect(page.locator(".ef-disclaimer")).toContainText("not price forecasts, factual verification");
  await expectReadable(event.locator("h3"));
  await expectNoHorizontalOverflow(page);
  expect(api.evaluations).toBe(0);
  expect(api.reads.every(read => read.path === "/api/v2/events")).toBe(true);
});

test("topic filters and explicit pagination preserve identity, deduplicate versions and only GET", async ({ page, api }) => {
  await page.goto("/app");
  await page.locator(".ef-event").first().locator(".ef-topics").getByRole("button", { name: "Apple equity", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`topic=${EVENT_APPLE}`));
  await expect(page.locator("#event-stream-title")).toHaveText("Apple");
  await expect.poll(() => api.reads.some(read => new URLSearchParams(read.search).get("beat_id") === EVENT_APPLE)).toBe(true);
  await expect(page.locator(".ef-meta-filter")).toContainText("Apple");
  await page.getByRole("button", { name: "Read earlier events", exact: true }).click();
  await expect(page.locator(".ef-event")).toHaveCount(2);
  expect(api.reads.some(read => new URLSearchParams(read.search).get("before") === "42")).toBe(true);
  await expect(page.getByRole("button", { name: "Read earlier events", exact: true })).toHaveCount(0);
  await page.locator(".ef-meta-filter").getByRole("button", { name: "Show all topics", exact: true }).click();
  await expect(page.locator(".ef-event")).toHaveCount(1);
  await expect(page).toHaveURL(/\/app$/);
  await page.locator(".ef-event").first().locator(".ef-topics").getByRole("button", { name: "Bitcoin crypto", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`topic=${EVENT_BITCOIN}`));
  expect(api.evaluations).toBe(0);
  await expectNoHorizontalOverflow(page);
});

for (const state of ["pending", "failed"] as const) test.describe(`${state} judgments`, () => {
  test.use({ scenario: { events: state } });
  test("null scores never become zero probabilities", async ({ page, api }) => {
    await page.goto("/app");
    await page.locator(".ef-event summary").click();
    await expect(page.locator(".ef-event")).toContainText("Not scored");
    await expect(page.locator(".ef-mapping .ef-mapping-route").first()).toHaveText("Unscored mapping");
    await expect(page.locator(".ef-quick-scores")).not.toContainText("0.0%");
    await expect(page.locator(".ef-score strong")).toHaveText(Array(8).fill("Not scored"));
    await expect(page.locator(".ef-provenance").filter({ hasText: state === "pending" ? "Scoring pending" : "Scoring failed" }).first()).toBeVisible();
    expect(api.evaluations).toBe(0);
    await expectNoHorizontalOverflow(page);
  });
});
for (const [state, title] of [["not_configured", "The flow is not configured yet."], ["empty", "No stored events in this view."], ["unavailable", "Stored events are unavailable."]] as const) test.describe(state, () => {
  test.use({ scenario: { events: state } });
  test("an honest empty state retains manual diagnostics", async ({ page, api }) => {
    await page.goto("/app");
    await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Inspect raw feeds in the engine", exact: true })).toHaveAttribute("href", "/app/engine");
    await expect(page.locator(".ef-event")).toHaveCount(0);
    if (state === "not_configured") await expect(page.locator(".ef-processing")).toContainText("Not enabled");
    expect(api.evaluations).toBe(0);
    await expectNoHorizontalOverflow(page);
  });
});
test.describe("budget and stale state", () => {
  test.use({ scenario: { events: "budget_exhausted" } });
  test("bounded processing status is sourced from the API", async ({ page }) => {
    await page.goto("/app");
    await expect(page.locator(".ef-processing")).toContainText("Processing budget or rate limit reached");
    await expect(page.locator(".ef-processing")).toContainText("Reserved today50");
    await page.route("**/api/v2/events?*", route => route.fulfill({ json: eventFixture("stale") }));
    await page.getByRole("button", { name: "Refresh events", exact: true }).click();
    await expect(page.locator(".ef-state")).toHaveText("Stale scoring");
    await expect(page.locator(".ef-snapshot")).toContainText("Partial processing coverage");
  });
});
test("failed refresh retains last snapshot, flags it, and recovers through an explicit read", async ({ page, api }) => {
  await page.goto("/app");
  await expect(page.locator(".ef-event")).toHaveCount(1);
  await page.route("**/api/v2/events?*", route => route.fulfill({ status: 503, json: { error: "TEST ONLY unavailable" } }));
  await page.getByRole("button", { name: "Refresh events", exact: true }).click();
  await expect(page.locator(".ef-stream").getByRole("alert")).toContainText("Showing the previous snapshot");
  await expect(page.locator(".ef-event")).toHaveCount(1);
  await page.unroute("**/api/v2/events?*");
  await page.getByRole("button", { name: "Retry read", exact: true }).click();
  await expect(page.locator(".ef-stream").getByRole("alert")).toHaveCount(0);
  expect(api.evaluations).toBe(0);
});
test("low-identity retrieval candidates remain visible but are excluded by mapping display policy", async ({ page, api }) => {
  const snapshot = eventFixture();
  snapshot.events[0]!.reports[0]!.topics[0]!.identity_probability = .01;
  await page.route("**/api/v2/events?*", route => route.fulfill({ json: snapshot }));
  await page.goto("/app");
  await expect(page.locator(".ef-sidebar")).toContainText("retrieval candidates, not verified mappings");
  await page.locator(".ef-event summary").click();
  const mapping = page.getByRole("region", { name: "Apple mapping", exact: true }).first();
  await expect(mapping.locator(".ef-mapping-route")).toHaveText("Excluded by display policy");
  await expect(mapping).toContainText("1.0%");
  await expect(page.locator(".ef-source-timeline > li")).toHaveCount(2);
  await expect(page.locator(".ef-detail-heading").first()).toContainText("identity ≥85.0% and relevance ≥70.0%");
  expect(api.evaluations).toBe(0);
  await expectNoHorizontalOverflow(page);
});
test("likely duplicates are visibly labeled by explicit policy without hiding either source", async ({ page }) => {
  const snapshot = eventFixture();
  snapshot.events[0]!.relationships[0]!.duplicate_probability = .958;
  await page.route("**/api/v2/events?*", route => route.fulfill({ json: snapshot }));
  await page.goto("/app");
  await page.locator(".ef-event summary").click();
  await expect(page.locator(".ef-relationship-label")).toHaveText("Likely duplicate");
  await expect(page.locator(".ef-source-timeline > li")).toHaveCount(2);
  await expect(page.locator(".ef-detail-body")).toContainText("display thresholds are policy, not validated accuracy");
});
test("malformed nested responses are rejected without crashing or fabricating empty coverage", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/api/v2/events?*", route => route.fulfill({ json: { ...eventFixture(), events: [{ ...eventFixture().events[0], reports: null }] } }));
  await page.goto("/app");
  await expect(page.locator(".ef-stream").getByRole("alert")).toContainText("Events are temporarily unavailable");
  await expect(page.locator(".ef-coverage")).toHaveCount(0);
  expect(errors).toEqual([]);
});
test("automatic reads are opt-in and pause while earlier pages are being read", async ({ page, api }) => {
  await page.clock.install({ time: new Date(EVENT_AT) });
  await page.goto("/app");
  await expect(page.locator(".ef-event")).toHaveCount(1);
  const toggle = page.getByRole("checkbox", { name: "Auto-refresh reads every minute", exact: true });
  await expect(toggle).not.toBeChecked();
  const count = () => api.reads.filter(read => read.path === "/api/v2/events").length;
  const initial = count();
  await page.clock.fastForward(61000);
  expect(count()).toBe(initial);
  await toggle.check();
  await page.clock.fastForward(61000);
  await expect.poll(count).toBe(initial + 1);
  await expect(page.getByRole("button", { name: "Refresh events", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Read earlier events", exact: true }).click();
  await expect(page.locator(".ef-event")).toHaveCount(2);
  const afterPaging = count();
  await page.clock.fastForward(61000);
  expect(count()).toBe(afterPaging);
  await expect(page.locator(".ef-heading-aside")).toContainText("Auto-refresh paused");
  expect(api.evaluations).toBe(0);
});
test.describe("initial HTTP failure", () => {
  test.use({ scenario: { events: "http_error" } });
  test("read errors never masquerade as empty successful coverage", async ({ page }) => {
    await page.goto("/app");
    await expect(page.locator(".ef-stream").getByRole("alert")).toContainText("Events are temporarily unavailable");
    await expect(page.locator(".ef-coverage")).toHaveCount(0);
    await expect(page.locator(".ef-empty")).toHaveCount(0);
  });
});

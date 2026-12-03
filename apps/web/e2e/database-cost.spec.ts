import { test, expect } from "./fixtures";

const endpoints = ["attention", "stock-screener", "stock-quotes", "events", "asset-engine/feed", "catalysts"];

test("anonymous snapshots omit credentials, avoid focus refetches and keep manual refresh canonical", async ({ page, context, api }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL as string;
  await context.addCookies([{ name: "TEST_ONLY_session", value: "must-not-reach-shared-snapshots", url: baseURL }]);
  const snapshots: Array<{ path: string; headers: Record<string, string> }> = [], direct: string[] = [];
  await page.route("**/api/public/snapshots/**", async route => {
    snapshots.push({ path: new URL(route.request().url()).pathname, headers: await route.request().allHeaders() });
    await route.fallback();
  });
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (endpoints.some(endpoint => path === "/api/v2/" + endpoint)) direct.push(path);
  });
  await page.goto("/app/stocks");
  await expect(page.getByRole("region", { name: "Market attention", exact: true })).toContainText("TEST ONLY measured move");
  await expect.poll(() => new Set(snapshots.map(row => row.path)).size).toBe(endpoints.length);
  for (const row of snapshots) {
    expect(row.headers.cookie, row.path).toBeUndefined();
    expect(row.headers.authorization, row.path).toBeUndefined();
  }
  expect(direct).toEqual([]);
  const before = snapshots.length;
  await page.evaluate(() => {
    const original = Object.getOwnPropertyDescriptor(document, "hidden");
    try {
      for (let i = 0; i < 5; i++) {
        Object.defineProperty(document, "hidden", { configurable: true, value: true }); document.dispatchEvent(new Event("visibilitychange"));
        Object.defineProperty(document, "hidden", { configurable: true, value: false }); document.dispatchEvent(new Event("visibilitychange"));
      }
    } finally { if (original) Object.defineProperty(document, "hidden", original); else Reflect.deleteProperty(document, "hidden"); }
  });
  await page.waitForTimeout(200);
  expect(snapshots.length).toBe(before);
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect.poll(() => new Set(direct).size).toBe(endpoints.length);
  expect(api.evaluations).toBe(0); expect(api.blockedWrites).toEqual([]);
});

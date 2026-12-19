import { test, expect } from "./fixtures";
import { expectNoHorizontalOverflow } from "./assertions";

test("public relaunch keeps account entry hidden on the landing and app", async ({ page }) => {
  for (const path of ["/", "/app/stocks"]) {
    await page.goto(path);
    await expect(page.locator(".rb-account-nav")).toHaveCount(0);
    if (page.viewportSize()!.width < 1000) {
      await page.getByRole("button", { name: "Open navigation menu", exact: true }).click();
      await expect(page.getByRole("dialog")).not.toContainText("Your account");
      await page.keyboard.press("Escape");
    }
    await expectNoHorizontalOverflow(page);
  }
});
test("sign-in redirects to the market while callback and session handlers stay disabled", async ({ page, request }) => {
  await page.goto("/sign-in?next=https://evil.example");
  await expect(page).toHaveURL(/\/app\/stocks$/);
  for (const path of ["/auth/session", "/auth/callback?code=private-code"]) {
    const response = await request.get(path);
    expect(response.status()).toBe(503);
    expect(response.headers()["cache-control"]).toContain("no-store");
    expect(response.headers()["referrer-policy"]).toBe("no-referrer");
    expect((await response.json()).error.code).toBe("authentication_disabled");
    expect(await response.text()).not.toContain("private-code");
  }
});

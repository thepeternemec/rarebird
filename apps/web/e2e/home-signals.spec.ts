import { test, expect } from "./fixtures";
import { expectNoHorizontalOverflow, expectWithinViewportX } from "./assertions";

test("signal examples work with the keyboard without market or inference requests", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/")) calls.push(path);
  });
  await page.goto("/");
  const section = page.getByRole("region", { name: "Signal preview" });
  await expect(section.getByText("Example data")).toBeVisible();
  for (const asset of ["Bitcoin", "Ethereum", "Solana"]) {
    const card = section.locator("details").filter({ hasText: asset });
    await expectWithinViewportX(card);
    const trigger = card.locator("summary");
    await trigger.press("Enter");
    await expect(card.getByText("Resolution rule")).toBeVisible();
    await expect(card.getByText("Signal analysis")).toBeVisible();
    await trigger.press("Space");
    await expect(card.locator("dl")).toBeHidden();
  }
  expect(calls).toEqual([]);
  await expectNoHorizontalOverflow(page);
});

test("signal explanations are available with scripts disabled", async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, javaScriptEnabled: false });
  try {
    await page.goto("/");
    const first = page.locator("#signals details").first();
    await first.locator("summary").click();
    await expect(first.getByText("Sample headline")).toBeVisible();
    await expect(page.getByRole("link", { name: "Explore signals" }).first()).toHaveAttribute("href", "/app/markets");
  } finally {
    await page.close();
  }
});

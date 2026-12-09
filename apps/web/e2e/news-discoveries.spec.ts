import { test, expect } from "./fixtures";
import { attentionFixture } from "./attention-fixtures";
import { expectNoHorizontalOverflow } from "./assertions";

test("crypto news discoveries remain visible without a market pick and open the exact asset window", async ({ page, api }) => {
  const data = attentionFixture("crypto"), asset = data.ranking[0]!, report = asset.news[0]!;
  data.ranking = [];
  data.news_discoveries = [{ beat_id: asset.beat_id, ticker: asset.ticker, label: asset.label, asset: "crypto", known_at: report.known_at,
    expires_at: "2026-12-01T14:58:00.000Z", priority: 40, score_kind: "heuristic_evidence_priority_not_probability",
    report: { ...report, title: "TEST ONLY Bitcoin treasury sale repays debt", product: .67, recency_weight: .99, contribution: .66,
      model: "TEST_ONLY_jev", request_hash: "TEST_ONLY_original_request", scored_at: "2026-11-30T14:59:00.000Z" } }];
  await page.route("**/api/{v2,public/snapshots}/attention?**", route => route.fulfill({ json: data }));
  await page.goto("/app/crypto");
  const discoveries = page.getByRole("region", { name: "News discoveries", exact: true });
  await expect(discoveries).toContainText("TEST ONLY Bitcoin treasury sale repays debt");
  await expect(page.locator(".ha-workspace [data-assessment-id]")).toHaveCount(0);
  await expect(discoveries.getByText("TEST_ONLY_original_request")).toBeHidden();
  await discoveries.getByText("Evidence", { exact: true }).click();
  await expect(discoveries).toContainText("TEST_ONLY_original_request");
  await discoveries.getByRole("button", { name: "Share BTC asset view" }).click();
  const dialog = page.getByRole("dialog", { name: "Share BTC research" });
  await expect(dialog.getByLabel("Public share link")).toHaveValue("https://www.rarebird.network/app/crypto?beat=b_06c91290de1c#asset-window");
  await page.keyboard.press("Escape");
  const open = discoveries.getByRole("link", { name: "Open BTC price and news" });
  const box = await open.boundingBox(); expect(box!.height).toBeGreaterThanOrEqual(44);
  await expectNoHorizontalOverflow(page);
  await open.click();
  await expect(page).toHaveURL(/\/app\/crypto\?beat=b_06c91290de1c#asset-window$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Bitcoin");
  expect(api.evaluations).toBe(0); expect(api.blockedWrites).toEqual([]);
});

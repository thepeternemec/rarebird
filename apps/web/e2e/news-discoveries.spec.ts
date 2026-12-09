import { test, expect } from "./fixtures";
import { attentionFixture } from "./attention-fixtures";
import { expectNoHorizontalOverflow } from "./assertions";

for (const asset of ["equity", "crypto"] as const) {
  test(`${asset} news and market findings share one frame, strip and navigation`, async ({ page, api }) => {
    const data = attentionFixture(asset), row = data.ranking[0]!, report = row.news[0]!;
    data.news_discoveries = [{ beat_id: row.beat_id, ticker: row.ticker, label: row.label, asset, known_at: report.known_at,
      expires_at: "2026-12-01T14:58:00.000Z", priority: 40, score_kind: "heuristic_evidence_priority_not_probability",
      report: { ...report, report_id: "TEST_ONLY_independent_report", title: `TEST ONLY ${row.ticker} independent news discovery`, product: .67, recency_weight: .99, contribution: .66,
        model: "TEST_ONLY_jev", request_hash: "TEST_ONLY_original_request", scored_at: "2026-11-30T15:00:00.000Z" } }];
    await page.route("**/api/{v2,public/snapshots}/attention?**", route => route.fulfill({ json: data }));
    const workspace = asset === "crypto" ? "crypto" : "stocks";
    await page.goto(`/app/${workspace}`);
    const frame = page.getByRole("region", { name: "Market attention", exact: true });
    await expect(frame.locator(".ha-track")).toHaveCount(1);
    await expect(frame.getByRole("heading", { level: 2, name: "Market attention", exact: true })).toHaveCount(1);
    await expect(frame.locator("[data-assessment-id]")).toHaveCount(1);
    await expect(frame.locator("[data-news-id]")).toHaveCount(1);
    await expect(frame.locator(".nd-panel")).toHaveCount(0);
    const card = frame.locator("[data-news-id]");
    await expect(card).toContainText(`TEST ONLY ${row.ticker} independent news discovery`);
    await expect(card).not.toContainText("attention /100");
    const market = frame.locator("[data-assessment-id]");
    expect((await card.boundingBox())!.width).toBeLessThanOrEqual((await frame.locator(".ha-marquee").boundingBox())!.width + 1);
    expect(Math.abs((await card.boundingBox())!.height - (await market.boundingBox())!.height)).toBeLessThan(1);
    await expect(page.getByRole("region", { name: "News discovery evidence", exact: true })).toHaveCount(0);
    await card.getByRole("button", { name: "Evidence", exact: true }).click();
    const evidence = page.getByRole("region", { name: "News discovery evidence", exact: true });
    await expect(evidence).toContainText("TEST_ONLY_original_request");
    await expect(evidence).toContainText("Market response and whether this information is priced in are unknown");
    await page.keyboard.press("Escape");
    await expect(evidence).toHaveCount(0);
    await expect(card.getByRole("button", { name: "Evidence", exact: true })).toBeFocused();
    await card.getByRole("button", { name: `Share ${row.ticker} asset view` }).click();
    const dialog = page.getByRole("dialog", { name: `Share ${row.ticker} research` });
    await expect(dialog.getByLabel("Public share link")).toHaveValue(`https://www.rarebird.network/app/${workspace}?beat=${row.beat_id}#asset-window`);
    await page.keyboard.press("Escape");
    const open = card.getByRole("link", { name: `Open ${row.ticker} price and news`, exact: true });
    expect((await open.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expectNoHorizontalOverflow(page);
    await open.click();
    await expect(page).toHaveURL(new RegExp(`/app/${workspace}\\?beat=${row.beat_id}#asset-window$`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(row.label);
    expect(api.evaluations).toBe(0); expect(api.blockedWrites).toEqual([]);
  });
}

test("news remains in the shared frame with no market assessment", async ({ page, api }) => {
  const data = attentionFixture("crypto"), row = data.ranking[0]!;
  data.ranking = [];
  data.news_discoveries = [{ beat_id: row.beat_id, ticker: row.ticker, label: row.label, asset: "crypto", known_at: null,
    expires_at: "2026-12-01T14:58:00.000Z", priority: 40, score_kind: "heuristic_evidence_priority_not_probability",
    report: { ...row.news[0]!, product: .67, recency_weight: .99, contribution: .66,
      model: "TEST_ONLY_jev", request_hash: "TEST_ONLY_original_request", scored_at: row.evaluated_at } }];
  await page.route("**/api/{v2,public/snapshots}/attention?**", route => route.fulfill({ json: data }));
  await page.goto("/app/crypto");
  const frame = page.getByRole("region", { name: "Market attention", exact: true });
  await expect(frame.locator("[data-news-id]")).toHaveCount(1);
  await expect(frame.locator("[data-assessment-id]")).toHaveCount(0);
  await expect(frame).not.toContainText("No qualifying measured moves");
  await expectNoHorizontalOverflow(page);
  expect(api.evaluations).toBe(0); expect(api.blockedWrites).toEqual([]);
});

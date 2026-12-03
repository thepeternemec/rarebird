import { test, expect, NVDA, AAPL, BTC, ETH } from './fixtures';
import { attentionFixture } from './attention-fixtures';
import { expectNoHorizontalOverflow } from './assertions';

test('workspace uses compact homepage scrolling blocks and inspects stored evidence on demand without chat', async ({ page, api }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/app/stocks'); const panel = page.getByRole('region', { name: 'Market attention', exact: true });
  await expect(panel).toContainText('TEST ONLY measured move'); await expect(panel).toContainText('Expires');
  await expect(panel.locator('.ha-track')).toHaveCSS('animation-name', 'ha-roll-left');
  expect((await panel.locator('[data-assessment-id]').first().boundingBox())!.height).toBeLessThanOrEqual(240);
  await expect(panel).not.toContainText('TEST ONLY fresh market and reporting evidence');
  await expect(panel).toContainText('1/3 candidate assets assessed');
  await expect(page.getByRole('region', { name: 'Ask Rarebird', exact: true })).toHaveCount(0);
  await panel.getByRole('button', { name: 'Pause attention feed', exact: true }).click();
  await panel.getByRole('button', { name: 'Details', exact: true }).click();
  const detail = panel.getByRole('region', { name: 'Attention assessment details', exact: true });
  await expect(detail).toContainText('TEST ONLY fresh market and reporting evidence');
  await expect(detail).toContainText('TEST ONLY a corrected report');
  await detail.getByText('Evidence and model provenance', { exact: true }).click();
  await expect(detail).toContainText('TEST_ONLY_request_hash');
  await expect(panel.locator('.ha-track')).toHaveCSS('animation-play-state', 'paused');
  await detail.getByRole('button', { name: 'Close finding', exact: true }).click();
  await expect(detail).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Details', exact: true })).toBeFocused();
  await panel.getByRole('link').filter({ hasText: 'NVDA' }).click(); await expect(page).toHaveURL(/beat=b_bb964843350e/);
  expect(api.evaluations).toBe(0); expect(api.blockedWrites).toEqual([]); await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: test.info().outputPath('market-attention.png'), fullPage: true });
});

test('crypto preserves exact class; failed reads remove current blocks and inspectors', async ({ page, api }) => {
  await page.goto('/app/crypto'); const panel = page.getByRole('region', { name: 'Market attention', exact: true });
  await expect(panel).toContainText('Bitcoin'); await expect(panel).not.toContainText('NVIDIA');
  await panel.getByRole('button', { name: 'Details', exact: true }).click();
  await expect(panel.getByRole('region', { name: 'Attention assessment details', exact: true })).toBeVisible();
  await page.route('**/api/{v2,public/snapshots}/attention?**', route => route.fulfill({ status: 503, json: { error: 'fixture outage' } }));
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(panel).toContainText('Preview unavailable'); await expect(panel.locator('[data-assessment-id]')).toHaveCount(0);
  await expect(panel.getByRole('region', { name: 'Attention assessment details', exact: true })).toHaveCount(0);
  expect(api.evaluations).toBe(0);
});

test('expired assessments cannot appear current even if storage returns them', async ({ page }) => {
  const fixture = attentionFixture(); fixture.ranking[0]!.expires_at = '2026-11-30T14:59:59.000Z';
  await page.route('**/api/{v2,public/snapshots}/attention?**', route => route.fulfill({ json: fixture }));
  await page.goto('/app/stocks'); const panel = page.getByRole('region', { name: 'Market attention', exact: true });
  await expect(panel.locator('[data-assessment-id]')).toHaveCount(0); await expect(panel).toContainText('not a quiet-market claim');
});

test('an open inspector disappears when its saved finding expires', async ({ page, api }) => {
  await page.goto('/app/stocks'); const panel = page.getByRole('region', { name: 'Market attention', exact: true });
  await panel.getByRole('button', { name: 'Details', exact: true }).click();
  await expect(panel.getByRole('region', { name: 'Attention assessment details', exact: true })).toBeVisible();
  await page.clock.setFixedTime(new Date('2026-11-30T15:02:00Z'));
  await expect(panel.locator('[data-assessment-id]')).toHaveCount(0);
  await expect(panel.getByRole('region', { name: 'Attention assessment details', exact: true })).toHaveCount(0);
  expect(api.evaluations).toBe(0);
});

test('discovery cards distinguish new reporting from ongoing watches and preserve original Jev scores', async ({ page, api }) => {
  const data = attentionFixture();
  const first = data.ranking[0]!;
  first.discovery = { tracked_since: '2026-11-30T14:00:00Z', changed_at: '2026-11-30T14:59:00Z', reason: 'new_reporting', report_keys: [], anchor: null };
  first.discovery_priority = 71;
  const ongoing = { ...first, id: 'TEST_ONLY_ongoing', beat_id: 'b_7d5acdda6186', ticker: 'AAPL', label: 'Apple', attention_score: 95,
    discovery_priority: 34, discovery: { ...first.discovery, reason: 'first_observed' as const, changed_at: '2026-11-30T11:00:00Z' } };
  data.ranking.push(ongoing);
  await page.route('**/api/{v2,public/snapshots}/attention?**', route => route.fulfill({ json: data }));
  await page.goto('/app/stocks');
  const panel = page.getByRole('region', { name: 'Market attention', exact: true });
  const cards = panel.locator('[data-assessment-id]');
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(0)).toContainText('New reporting');
  await expect(cards.nth(0)).toContainText('72.5');
  await expect(cards.nth(1)).toContainText('Ongoing watch');
  await expect(cards.nth(1)).toContainText('95.0');
  expect(api.evaluations).toBe(0); expect(api.blockedWrites).toEqual([]);
  await expectNoHorizontalOverflow(page);
});


test('attention cards show the reported development before the small return and link its actual source', async ({ page, api }) => {
  const data = attentionFixture(), row = data.ranking[0]!;
  row.news.push({ ...row.news[0]!, report_id: 'TEST_ONLY_results', title: 'TEST ONLY issuer cuts annual profit outlook', source: 'TEST ONLY results wire', url: 'https://example.test/results' });
  row.lead_report_id = 'TEST_ONLY_results';
  row.what_changed = '“TEST ONLY issuer cuts annual profit outlook” — TEST ONLY results wire. Trading volume was 3 times its baseline. The price moved down 0.15% over the measured five-minute window. Further evidence remains available in the inspector.';
  await page.route('**/api/{v2,public/snapshots}/attention?**', route => route.fulfill({ json: data }));
  await page.goto('/app/stocks');
  const panel = page.getByRole('region', { name: 'Market attention', exact: true });
  const card = panel.locator('[data-assessment-id]').first();
  await expect(card.locator('.ha-change')).toContainText('issuer cuts annual profit outlook');
  await expect(card.locator('.ha-source a')).toHaveAttribute('href', 'https://example.test/results');
  await expect(card.locator('.ha-source')).toContainText('TEST ONLY results wire');
  await card.getByRole('button', { name: 'Details', exact: true }).click();
  await expect(panel.getByRole('region', { name: 'Attention assessment details', exact: true })).toContainText('Further evidence remains available in the inspector.');
  expect(api.evaluations).toBe(0); expect(api.blockedWrites).toEqual([]);
  await expectNoHorizontalOverflow(page);
});


for (const item of [
  { market: 'stocks', initial: AAPL, target: NVDA, price: '$184.32', headline: 'NVIDIA fixture title 1' },
  { market: 'crypto', initial: ETH, target: BTC, price: '$63,456.78', headline: 'Bitcoin fixture title 1' },
]) {
  test(`clicking the ${item.market} attention card body opens the exact price and news window`, async ({ page, api }) => {
    await page.goto(`/app/${item.market}?beat=${item.initial.beat_id}`);
    const card = page.getByRole('region', { name: 'Market attention', exact: true }).locator('[data-assessment-id]').first();
    // Click the description area, away from the ticker, source and Details control.
    await card.click({ position: { x: 100, y: 112 } });
    await expect(page).toHaveURL(`/app/${item.market}?beat=${item.target.beat_id}#asset-window`);
    const window = page.getByRole('article', { name: `${item.target.label} trader window`, exact: true });
    await expect(window).toBeFocused();
    await expect(window.locator('.tw-main-price')).toContainText(item.price);
    await expect(window.locator('.tw-news')).toContainText(item.headline);
    await expect(window.locator('.tw-asset-heading')).toBeInViewport();
    expect(api.evaluations).toBe(0); expect(api.blockedWrites).toEqual([]);
    await expectNoHorizontalOverflow(page);
  });
}

test('attention card navigation supports the keyboard and leaves external sources independent', async ({ page, context, api }) => {
  await page.goto('/app/stocks');
  const card = page.getByRole('region', { name: 'Market attention', exact: true }).locator('[data-assessment-id]').first();
  await context.route('https://example.test/report', route => route.fulfill({ contentType: 'text/html', body: '<title>TEST ONLY source</title>' }));
  const popupReady = page.waitForEvent('popup');
  await card.locator('.ha-source a').click();
  const popup = await popupReady;
  await expect(popup).toHaveURL('https://example.test/report');
  await popup.close();
  await expect(page).toHaveURL('/app/stocks');
  const link = card.getByRole('link', { name: 'Open NVDA NVIDIA price and news', exact: true });
  await link.focus(); await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`/app/stocks?beat=${NVDA.beat_id}#asset-window`);
  await expect(page.getByRole('article', { name: 'NVIDIA trader window', exact: true })).toBeFocused();
  expect(api.evaluations).toBe(0); expect(api.blockedWrites).toEqual([]);
});

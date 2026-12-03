import { test, expect } from './fixtures';
import { attentionFixture } from './attention-fixtures';
import { expectNoHorizontalOverflow } from './assertions';
test('workspace shows persisted asset assessment, invalidation and expiry without inference', async ({ page, api }) => {
  await page.goto('/app/stocks'); const panel = page.getByRole('region', { name: 'Market attention' });
  await expect(panel).toContainText('TEST ONLY measured move');
  await expect(panel).toContainText('TEST ONLY fresh market and reporting evidence');
  await expect(panel).toContainText('TEST ONLY a corrected report'); await expect(panel).toContainText('Expires');
  await expect(panel).toContainText('1/3 candidate assets assessed');
  await panel.getByRole('link').filter({ hasText: 'NVDA' }).click(); await expect(page).toHaveURL(/beat=b_bb964843350e/);
  expect(api.evaluations).toBe(0); await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: test.info().outputPath('market-attention.png'), fullPage: true });
});
test('crypto preserves exact class; failed reads remove current assessments', async ({ page, api }) => {
  await page.goto('/app/crypto'); const panel = page.getByRole('region', { name: 'Market attention' });
  await expect(panel).toContainText('Bitcoin'); await expect(panel).not.toContainText('NVIDIA');
  await page.route('**/api/v2/attention?**', route => route.fulfill({ status: 503, json: { error: 'fixture outage' } }));
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(panel).toContainText('Refresh unavailable'); await expect(panel.locator('.ms-assessment')).toHaveCount(0);
  expect(api.evaluations).toBe(0);
});
test('expired assessments cannot appear current even if storage returns them', async ({ page }) => {
  const fixture = attentionFixture(); fixture.ranking[0]!.expires_at = '2026-11-30T14:59:59.000Z';
  await page.route('**/api/v2/attention?**', route => route.fulfill({ json: fixture }));
  await page.goto('/app/stocks'); const panel = page.getByRole('region', { name: 'Market attention' });
  await expect(panel.locator('.ms-assessment')).toHaveCount(0); await expect(panel).toContainText('not proof that nothing happened');
});

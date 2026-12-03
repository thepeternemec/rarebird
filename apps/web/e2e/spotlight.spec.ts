import { test, expect } from './fixtures';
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
  await panel.getByRole('button', { name: 'Inspect', exact: true }).click();
  const detail = panel.getByRole('region', { name: 'Attention assessment details', exact: true });
  await expect(detail).toContainText('TEST ONLY fresh market and reporting evidence');
  await expect(detail).toContainText('TEST ONLY a corrected report');
  await detail.getByText('Evidence and model provenance', { exact: true }).click();
  await expect(detail).toContainText('TEST_ONLY_request_hash');
  await expect(panel.locator('.ha-track')).toHaveCSS('animation-play-state', 'paused');
  await detail.getByRole('button', { name: 'Close finding', exact: true }).click();
  await expect(detail).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Inspect', exact: true })).toBeFocused();
  await panel.getByRole('link').filter({ hasText: 'NVDA' }).click(); await expect(page).toHaveURL(/beat=b_bb964843350e/);
  expect(api.evaluations).toBe(0); expect(api.blockedWrites).toEqual([]); await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: test.info().outputPath('market-attention.png'), fullPage: true });
});

test('crypto preserves exact class; failed reads remove current blocks and inspectors', async ({ page, api }) => {
  await page.goto('/app/crypto'); const panel = page.getByRole('region', { name: 'Market attention', exact: true });
  await expect(panel).toContainText('Bitcoin'); await expect(panel).not.toContainText('NVIDIA');
  await panel.getByRole('button', { name: 'Inspect', exact: true }).click();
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
  await panel.getByRole('button', { name: 'Inspect', exact: true }).click();
  await expect(panel.getByRole('region', { name: 'Attention assessment details', exact: true })).toBeVisible();
  await page.clock.setFixedTime(new Date('2026-11-30T15:02:00Z'));
  await expect(panel.locator('[data-assessment-id]')).toHaveCount(0);
  await expect(panel.getByRole('region', { name: 'Attention assessment details', exact: true })).toHaveCount(0);
  expect(api.evaluations).toBe(0);
});

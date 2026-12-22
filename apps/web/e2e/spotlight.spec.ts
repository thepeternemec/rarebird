import { test, expect, NVDA, AAPL, BTC, ETH } from './fixtures';
import { attentionFixture, emergingAttentionFixture } from './attention-fixtures';
import { expectNoHorizontalOverflow } from './assertions';

test('workspace uses compact homepage scrolling blocks and inspects stored evidence on demand without chat', async ({ page, api }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/app/stocks'); const panel = page.getByRole('region', { name: 'Market attention', exact: true });
  await expect(panel).toContainText('TEST ONLY measured move'); await expect(panel).toContainText('Expires');
  await expect(panel.locator('.ha-track')).toHaveCSS('animation-name', 'ha-roll-left');
  expect((await panel.locator('[data-assessment-id]').first().boundingBox())!.height).toBeLessThanOrEqual(280);
  const card = panel.locator('[data-assessment-id]').first();
  const footerLayout = await card.locator('footer').evaluate(element => {
    const expiry = element.querySelector('.ha-times')!, actions = element.querySelector('.ha-actions')!;
    const items = Array.from(actions.children).map(child => child.matches('.rb-share-control') ? child.querySelector('button')! : child);
    const bounds = element.getBoundingClientRect();
    return { expiryAboveActions: expiry.getBoundingClientRect().bottom <= actions.getBoundingClientRect().top,
      labelsIntact: [expiry, ...items].every(item => getComputedStyle(item).whiteSpace === 'nowrap' && item.scrollWidth <= item.clientWidth + 1),
      targetsFit: items.every(item => { const rect = item.getBoundingClientRect(); return rect.height >= 44 && rect.width >= 44 && rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1; }) };
  });
  expect(footerLayout).toEqual({ expiryAboveActions: true, labelsIntact: true, targetsFit: true });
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
  await panel.getByRole('link', { name: 'Open NVDA asset window', exact: true }).press('Enter'); await expect(page).toHaveURL(/beat=b_bb964843350e/);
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

test('Emerging evidence stays prose-first, bounded and read-only at 320px with unknowns and original provenance', async ({ page, api }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const data = emergingAttentionFixture();
  await page.route('**/api/{v2,public/snapshots}/attention?**', route => route.fulfill({ json: data }));
  await page.goto('/app/stocks');
  const panel = page.getByRole('region', { name: 'Market attention', exact: true });
  const card = panel.locator('[data-assessment-id]').first();
  await expect(card).toContainText('Emerging · Stock');
  await expect(card).toContainText('TEST ONLY issuer reports a new supply agreement');
  await expect(card).toContainText('TEST ONLY supply terms could change revenue');
  await expect(card).toContainText('Response: No significant response observed');
  await expect(card.locator('.ha-score')).toHaveCount(0);
  expect((await card.boundingBox())!.height).toBeLessThanOrEqual(280);
  await panel.getByRole('button', { name: 'Pause attention feed', exact: true }).click();
  await card.getByRole('button', { name: 'Details', exact: true }).click();
  const detail = panel.getByRole('region', { name: 'Attention assessment details', exact: true });
  const evidence = detail.getByRole('region', { name: 'Emerging evidence', exact: true });
  await expect(evidence.locator('dl > div').filter({ hasText: 'Changed expectations' })).toContainText('Unknown');
  await expect(evidence).toContainText('0 routine · 1 minor · 2 meaningful · 3 major · 4 transformational');
  await expect(evidence).toContainText('Publication → collection: Unknown');
  await expect(evidence).toContainText('Collection → assessment: Unknown');
  await expect(evidence).toContainText('Source excerpt: Explicitly missing');
  await expect(evidence).toContainText('no full-text claim is implied');
  await expect(evidence).toContainText('does not establish that information is unpriced');
  await expect(evidence.getByRole('link', { name: 'TEST ONLY earlier supplier talks' })).toHaveAttribute('href', 'https://example.test/earlier');
  await detail.getByText('Evidence and model provenance', { exact: true }).click();
  await expect(detail).toContainText('72.5 attention /100');
  await expect(detail).toContainText('Original Jev scores: meaningful 0.9');
  await expect(detail).toContainText('Original scores: identity 0.98');
  await expect(detail).toContainText('TEST_ONLY_request_hash');
  await panel.getByText('Prospective tracking summary', { exact: true }).click();
  await expect(panel.locator('.ms-evaluation')).toContainText('Tracking started: Unknown');
  await expect(panel.locator('.ms-evaluation')).toContainText('Initial all-event cohort — Outcomes observed: 0 · Pending: 4 · Missing: 1');
  await expect(panel.locator('.ms-evaluation')).toContainText('First-qualification cohort — Outcomes observed: 0 · Pending: 2 · Missing: 0');
  await expect(panel.locator('.ms-evaluation')).toContainText('Same evaluated batch only');
  await expect(panel.locator('.ms-evaluation')).toContainText('Raw incumbent score versus contextual qualifier priority, before age discount');
  await expect(panel.locator('.ms-evaluation')).toContainText('Paired entries: 0 · Censored entries: 2');
  await expect(panel.locator('.ms-evaluation')).toContainText('Mean paired ranking lead: Unknown');
  await expect(panel.locator('.ms-evaluation')).toContainText('not a public-information lead measurement');
  await expect(panel.locator('.ms-evaluation')).toContainText('Reviewed: 0 · Labeled false alerts: 0 · Unreviewed: 2');
  await expect(panel.locator('.ms-evaluation')).toContainText('No reviewed labels; no rate available');
  await expect(panel.locator('.ms-evaluation')).not.toContainText(/accuracy|profit|false.alert rate/i);
  await expectNoHorizontalOverflow(page);
  expect(api.evaluations).toBe(0); expect(api.blockedWrites).toEqual([]);
});

for (const response of ['unknown', 'reaction_underway', 'no_significant_response_observed'] as const) {
  test(`developing with ${response} is New development, never Emerging or early`, async ({ page, api }) => {
    const data = emergingAttentionFixture('crypto'), event = data.ranking[0]!.emerging!;
    event.status = 'developing'; event.market_response = response;
    await page.route('**/api/{v2,public/snapshots}/attention?**', route => route.fulfill({ json: data }));
    await page.goto('/app/crypto');
    const panel = page.getByRole('region', { name: 'Market attention', exact: true });
    const card = panel.locator('[data-assessment-id]').first();
    await expect(card).toContainText('New development · Crypto');
    await expect(card).not.toContainText(/Emerging|early/i);
    await expect(card).toContainText(`Response: ${response === 'unknown' ? 'Unknown' : response === 'reaction_underway' ? 'Reaction underway' : 'No significant response observed'}`);
    await expect(card.locator('h3').getByRole('link', { name: /BTC/ })).toHaveAttribute('href', '/app/crypto?beat=b_06c91290de1c#asset-window');
    expect(api.evaluations).toBe(0); expect(api.blockedWrites).toEqual([]);
  });
}

for (const response of ['unknown', 'reaction_underway'] as const) {
  test(`emerging status alone cannot claim Emerging with ${response} response`, async ({ page, api }) => {
    const data = emergingAttentionFixture(); data.ranking[0]!.emerging!.market_response = response;
    await page.route('**/api/{v2,public/snapshots}/attention?**', route => route.fulfill({ json: data }));
    await page.goto('/app/stocks');
    const card = page.locator('[data-assessment-id]').first();
    await expect(card).toContainText('New development'); await expect(card).not.toContainText('Emerging');
    expect(api.evaluations).toBe(0); expect(api.blockedWrites).toEqual([]);
  });
}

for (const market of ["stocks", "crypto", "markets"]) {
  test(`the ${market} workspace shares cloud movement with the feed motion control`, async ({ page, api }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/app/" + market);
    const header = page.locator(".tw-focus");
    await header.scrollIntoViewIfNeeded();
    const clouds = header.locator(".flight-cloud");
    await expect(header.locator("canvas")).toHaveCount(0);
    await expect(clouds).toHaveCount(2);
    const position = () => clouds.evaluateAll(nodes => nodes.map(node => getComputedStyle(node).transform));
    await expect(clouds.first()).toHaveCSS("animation-play-state", "running");
    const first = await position();
    await expect.poll(position).not.toEqual(first);
    const toggle = header.getByRole("button", { name: /^Pause / });
    await toggle.click();
    await expect(header.getByRole("button", { name: /^Resume / })).toHaveAttribute("aria-pressed", "true");
    await expect(clouds.first()).toHaveCSS("animation-play-state", "paused");
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
    const frozen = await position();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
    expect(await position()).toEqual(frozen);
    await page.keyboard.press("Enter");
    await expect.poll(position).not.toEqual(frozen);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(clouds.first()).toHaveCSS("animation-name", "none");
    await expect(toggle).toBeHidden();
    await expectNoHorizontalOverflow(page);
    expect(api.blockedWrites).toEqual([]);
    expect(api.evaluations).toBe(0);
  });
}

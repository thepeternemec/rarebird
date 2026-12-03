import { test, expect } from './fixtures';
import { expectNoHorizontalOverflow } from './assertions';

async function expectNoQuestionForm(page: import('@playwright/test').Page) {
  await expect(page.getByRole('region', { name: 'Ask Rarebird', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Ask Rarebird', exact: true })).toHaveCount(0);
  await expect(page.locator('.research-question, #ask-rarebird, .research-question-form')).toHaveCount(0);
}

test('stock and crypto workspaces show attention and selected-asset evidence without a question form', async ({ page, api }) => {
  const researchRequests: string[] = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname.endsWith('/v2/research')) researchRequests.push(request.url());
  });
  for (const [path, name] of [
    ['/app/stocks?beat=b_bb964843350e', 'NVIDIA trader window'],
    ['/app/crypto?coin=bitcoin', 'Bitcoin trader window'],
  ] as const) {
    await page.goto(path);
    await expectNoQuestionForm(page);
    await expect(page.getByRole('region', { name: 'Market attention', exact: true })).toBeVisible();
    await expect(page.getByRole('article', { name, exact: true })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  }
  expect(researchRequests).toEqual([]);
  expect(api.blockedWrites).toEqual([]);
});

test('public research guide leads to attention, not in-app questions', async ({ page, api }) => {
  for (const path of ['/', '/docs/try']) {
    await page.goto(path);
    await expectNoQuestionForm(page);
    await expect(page.locator('a[href*="#ask-rarebird"]')).toHaveCount(0);
  }
  await page.getByRole('link', { name: 'Explore crypto attention', exact: true }).click();
  await expect(page).toHaveURL(/\/app\/crypto#market-attention$/);
  await expect(page.getByRole('region', { name: 'Market attention', exact: true })).toBeVisible();
  await expectNoQuestionForm(page);
  expect(api.blockedWrites).toEqual([]);
});

test('legacy Ask URLs retain asset scope and lead to market attention without a form', async ({ page, api }) => {
  for (const [legacy, target] of [
    ['/ask', /\/app\/stocks#market-attention$/],
    ['/ask?ticker=NVDA', /\/app\/stocks\?beat=b_bb964843350e#market-attention$/],
    ['/ask?coin=bitcoin', /\/app\/crypto\?coin=bitcoin#market-attention$/],
  ] as const) {
    await page.goto(legacy);
    await expect(page).toHaveURL(target);
    await expect(page.locator('#market-attention')).toBeVisible();
    await expectNoQuestionForm(page);
  }
  expect(api.blockedWrites).toEqual([]);
});

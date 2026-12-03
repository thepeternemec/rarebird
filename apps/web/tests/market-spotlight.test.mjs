import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
const require = createRequire(import.meta.url);
function load(path, stubs = {}) { const { outputText } = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }); const m = { exports: {} }; new Function('require', 'module', 'exports', outputText)(n => stubs[n] ?? (n.endsWith('.css') ? {} : require(n)), m, m.exports); return m.exports; }
// Load source contracts without a build so the test is safe beside concurrent API work.
const attentionContract = load('../../../packages/contracts/src/attention-assessment.ts', { './stock-attention.js': load('../../../packages/contracts/src/stock-attention.ts') });
const { attentionFixture } = load('../e2e/attention-fixtures.ts');
const { MarketSpotlightPanel } = load('../components/site/market-spotlight.tsx', { '@rarebird/contracts': attentionContract, 'next/link': { default: ({ children, scroll, ...props }) => createElement('a', props, children) }, '@/lib/workspace-links': { workspaceAssetHref: id => '/app/stocks?beat=' + id }, './content': { API_BASE: '/api' } });
const now = Date.parse('2026-11-30T15:00:00Z');
const render = (data, props = {}) => renderToStaticMarkup(createElement(MarketSpotlightPanel, { data, now, ...props }));
test('shared attention renders why, invalidation, expiry, partial coverage and exact stored provenance', () => {
  const data = attentionFixture(); attentionContract.AttentionAssessmentFeedResponseSchema.parse(data);
  const html = render(data);
  for (const text of ['Market attention', 'TEST ONLY measured move', 'TEST ONLY fresh market', 'TEST ONLY a corrected report', 'Expires', '72.5', 'partial', 'TEST_ONLY_assessment', 'TEST_ONLY_request_hash', 'TEST ONLY publisher', '1/3']) assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /Gainers spotlight|Losers spotlight/);
});
test('expired, future-evaluated or wrong-class rows never appear current', () => {
  for (const update of [row => { row.expires_at = new Date(now).toISOString(); }, row => { row.evaluated_at = new Date(now + 1).toISOString(); }, row => { row.asset = 'crypto'; }]) {
    const data = attentionFixture(); update(data.ranking[0]); assert.doesNotMatch(render(data), /class="ms-assessment"/);
  }
});
test('expired or failed snapshots cannot retain current assessment rows', () => {
  for (const props of [{ now: now + 60001 }, { failed: true }]) assert.doesNotMatch(render(attentionFixture(), props), /class="ms-assessment"/);
});
test('loading crypto retains selected asset class and empty coverage is not a quiet-market claim', () => {
  assert.match(render(null, { asset: 'crypto', loading: true }), /Crypto/);
  const data = attentionFixture(); data.ranking = []; data.status = 'empty'; assert.match(render(data), /not proof that nothing happened/);
});

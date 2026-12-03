import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
const require = createRequire(import.meta.url);
function load(path, stubs = {}) { const { outputText } = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }); const m = { exports: {} }; new Function('require', 'module', 'exports', outputText)(n => stubs[n] ?? (n.endsWith('.css') ? {} : require(n)), m, m.exports); return m.exports; }
const attentionContract = load('../../../packages/contracts/src/attention-assessment.ts', { './stock-attention.js': load('../../../packages/contracts/src/stock-attention.ts') });
const { attentionFixture } = load('../e2e/attention-fixtures.ts');
const shared = load('../components/site/home-attention-preview.tsx', { '@rarebird/contracts': attentionContract, './content': { API_BASE: '/api' } });
const { MarketSpotlightPanel, AttentionAssessmentDetail } = load('../components/site/market-spotlight.tsx', { '@rarebird/contracts': attentionContract, './home-attention-preview': shared, './content': { API_BASE: '/api' } });
const now = Date.parse('2026-11-30T15:00:00Z');
const render = (data, props = {}) => renderToStaticMarkup(createElement(MarketSpotlightPanel, { data, now, ...props }));
test('workspace uses the exact compact homepage cards, source, score, expiry and pause control', () => {
  const data = attentionFixture(); attentionContract.AttentionAssessmentFeedResponseSchema.parse(data);
  const html = render(data);
  for (const text of ['Market attention', 'TEST ONLY measured move', 'Expires', '72.5', 'Partial coverage', 'TEST_ONLY_assessment', 'TEST ONLY publisher', '1/3', 'ha-track', 'ha-card', 'Pause attention feed', 'id="market-attention"']) assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /TEST ONLY fresh market|TEST ONLY a corrected report|ASK RAREBIRD|<textarea/);
  assert.match(html, /<button type="button" class="ha-inspect"/);
});
test('full stored explanation and exact provenance remain available in the on-demand inspector', () => {
  const html = renderToStaticMarkup(createElement(AttentionAssessmentDetail, { assessment: attentionFixture().ranking[0], onClose() {} }));
  for (const text of ['TEST ONLY fresh market', 'TEST ONLY a corrected report', 'TEST_ONLY_request_hash', 'TEST_ONLY_assessment', 'TEST ONLY publisher', 'Close finding', 'Evidence and model provenance']) assert.ok(html.includes(text), text);
});
test('all ten original workspace findings survive the loop rather than repeating only the first six', () => {
  const data = attentionFixture(); data.ranking = Array.from({ length: 10 }, (_, n) => ({ ...data.ranking[0], id: `TEST_${n}`, ticker: `ASSET_${n}` }));
  const html = render(data); assert.equal([...html.matchAll(/data-assessment-id=/g)].length, 10);
  assert.match(html, /ASSET_9/); assert.match(html, /Looping 10 current findings/); assert.match(html, /animation-duration:100s/);
});
test('expired, future-evaluated or wrong-class rows never appear current', () => {
  for (const update of [row => { row.expires_at = new Date(now).toISOString(); }, row => { row.evaluated_at = new Date(now + 1).toISOString(); }, row => { row.asset = 'crypto'; }]) {
    const data = attentionFixture(); update(data.ranking[0]); assert.doesNotMatch(render(data), /data-assessment-id=/);
  }
});
test('expired or failed snapshots cannot retain current assessment rows', () => {
  for (const props of [{ now: now + 60001 }, { failed: true }]) assert.doesNotMatch(render(attentionFixture(), props), /data-assessment-id=/);
});
test('loading crypto retains selected asset class and empty coverage is not a quiet-market claim', () => {
  assert.match(render(null, { asset: 'crypto', loading: true }), /Crypto attention/);
  const data = attentionFixture(); data.ranking = []; data.status = 'empty'; assert.match(render(data), /not a quiet-market claim/);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
const require = createRequire(import.meta.url);
function load(path, stubs = {}) { const { outputText } = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }); const m = { exports: {} }; new Function('require', 'module', 'exports', outputText)(n => stubs[n] ?? require(n), m, m.exports); return m.exports; }
const { attentionFixture } = load('../e2e/attention-fixtures.ts');
const helper = load('../../api/src/lib/research-attention.ts', { './attention-assessment-store.js': { readAttentionAssessments: async () => { throw Error('no storage in source test'); } } });
const asset = { beat_id: 'b_bb964843350e', ticker: 'NVDA', label: 'NVIDIA', keywords: ['Nvidia Corp'] };
const now = Date.parse('2026-11-30T15:00:00Z');
test('attention routing is narrow, exact-asset context works, and topic questions stay in research', () => {
  for (const q of ['What newly deserves attention?', 'Why was NVIDIA flagged?', 'What should I investigate now?', 'What would invalidate the NVIDIA assessment?']) assert.equal(helper.asksAboutAttention(q), true, q);
  for (const q of ['What is happening with NVIDIA?', 'Why is NVIDIA moving?', 'What changed with NVIDIA today?']) assert.equal(helper.asksForAssetAssessment(q, [asset]), true, q);
  for (const q of ['What changed with NVIDIA dividends?', 'Why is NVIDIA moving production to Asia?', 'What happened last year?', 'What is NVIDIA’s price?', 'Compare NVIDIA and AMD']) assert.equal(helper.asksForAssetAssessment(q, [asset]), false, q);
});
test('research preserves persisted ID/prose/evidence/null scores and exact-ID query', async () => {
  const feed = attentionFixture(); const calls = [];
  const selected = await helper.questionAssessments('Why was NVIDIA flagged?', [asset], async raw => { calls.push(raw); return feed; }, now);
  assert.deepEqual(calls, [{ beat_id: asset.beat_id, limit: 1 }]);
  const result = helper.assessmentResearchResponse({ question: 'Why was NVIDIA flagged?', flow: [] }, selected.assessments, selected.feeds, now);
  assert.equal(result.attention_assessments[0].id, feed.ranking[0].id);
  assert.ok(result.answer.answer.includes(feed.ranking[0].why_now)); assert.ok(result.answer.next_checks[0].includes(feed.ranking[0].invalidation));
  assert.equal(result.evidence[0].url, feed.ranking[0].news[0].url);
  assert.equal(result.status, 'partial');
  assert.ok(result.answer.answer.length <= 900);
  const invalidation = helper.assessmentResearchResponse({ question: 'What would invalidate the NVIDIA assessment?', flow: [] }, selected.assessments, selected.feeds, now);
  assert.ok(invalidation.answer.answer.includes(feed.ranking[0].invalidation));
  assert.equal(helper.asksForBroadAttention('What newly deserves attention?'), true);
  assert.equal(helper.asksForBroadAttention('What would invalidate this assessment?'), false);
});
test('expired or wrong-ID assessments cannot answer; missing coverage is explicit', async () => {
  for (const update of [row => { row.expires_at = new Date(now).toISOString(); }, row => { row.beat_id = 'wrong'; }, row => { row.evaluated_at = new Date(now + 1).toISOString(); }]) {
    const feed = attentionFixture(); update(feed.ranking[0]); const result = await helper.questionAssessments('What changed?', [asset], async () => feed, now); assert.equal(result.assessments.length, 0);
  }
  const result = helper.assessmentResearchResponse({ flow: [] }, [], [], now); assert.equal(result.answer, null); assert.match(result.message, /does not mean nothing happened/);
});

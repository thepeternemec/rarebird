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
const { attentionFixture, emergingAttentionFixture } = load('../e2e/attention-fixtures.ts');
const news = load('../components/site/news-discoveries.tsx', { './share-discovery': { default: () => null }, '@/lib/discovery-sharing': {
  assetSharePath: n => `/app/${n.asset === 'crypto' ? 'crypto' : 'stocks'}?beat=${n.beat_id}#asset-window`, safeEvidenceUrl: s => s.startsWith('https://') ? s : undefined,
} });
const shared = load('../components/site/home-attention-preview.tsx', { './cloud-layers': load('../components/site/cloud-layers.tsx'), './news-discoveries': news, './share-discovery': { default: () => null }, '@rarebird/contracts': attentionContract, './use-attention-feed': {} });
const { MarketSpotlightPanel, AttentionAssessmentDetail } = load('../components/site/market-spotlight.tsx', { './share-discovery': { default: () => null }, '@rarebird/contracts': attentionContract, './news-discoveries': news, './home-attention-preview': shared, './use-attention-feed': {} });
const now = Date.parse('2026-11-30T15:00:00Z');
const render = (data, props = {}) => renderToStaticMarkup(createElement(MarketSpotlightPanel, { data, now, ...props }));
test('workspace uses the exact compact homepage cards, source, score, expiry and pause control', () => {
  const data = attentionFixture(); attentionContract.AttentionAssessmentFeedResponseSchema.parse(data);
  const html = render(data);
  for (const text of ['Market attention', 'TEST ONLY measured move', 'Expires', '72.5', 'Partial coverage', 'TEST_ONLY_assessment', 'TEST ONLY publisher', '1/3', 'ha-track', 'ha-card', 'Pause attention feed', 'id="market-attention"']) assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /TEST ONLY fresh market|TEST ONLY a corrected report|ASK RAREBIRD|<textarea/);
  assert.match(html, /<button type="button" class="ha-details"/);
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

test('Emerging inspector separates judgments, unknown baselines, excerpts, latency and original provenance', () => {
  const data = emergingAttentionFixture(), row = data.ranking[0], original = structuredClone(row);
  attentionContract.AttentionAssessmentFeedResponseSchema.parse(data);
  const html = renderToStaticMarkup(createElement(AttentionAssessmentDetail, { assessment: row, onClose() {} }));
  for (const text of ['Emerging evidence', 'New information', 'Changed expectations</dt><dd>Unknown', '2/4 · meaningful', '0 routine · 1 minor · 2 meaningful · 3 major · 4 transformational', 'Evidence support', 'Checkpoint</dt><dd>None / unknown', 'Market response scope', 'TEST ONLY five-minute venue window', 'does not establish that information is unpriced', 'Explicitly missing', 'no full-text claim is implied', 'TEST ONLY earlier supplier talks', 'https://example.test/earlier', 'Prior coverage: supplied', 'Unknown — no expectations baseline supplied', 'Publication → collection: Unknown', 'Collection → assessment: Unknown', 'Publication → assessment: 120 s', 'Original Jev scores: meaningful 0.9', 'current attention 0.8', 'market support 0.9', 'contradiction 0.1', 'Original scores: identity 0.98', 'request ID TEST_ONLY_request', 'TEST_ONLY_request_hash', 'TEST_ONLY_input_hash', '72.5 attention /100', 'Residual z: Unknown', 'Volatility ratio: Unknown']) assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /Publication → collection: 0|Collection → assessment: 0|proves (?:it is |the news is )?unpriced|full article confirms|first reported/i);
  assert.deepEqual(row, original, 'rendering must never change original judgments or provenance');
});

test('source excerpts are verbatim escaped evidence; missing context never becomes a claimed baseline', () => {
  const row = emergingAttentionFixture().ranking[0];
  row.emerging.context.report.excerpt = 'TEST ONLY source excerpt <not markup> & quoted evidence';
  row.emerging.context.earlier_reports = []; row.emerging.context.prior_coverage = 'missing';
  row.emerging.new_information = null; row.emerging.evidence_support = null; row.emerging.materiality = null;
  const html = renderToStaticMarkup(createElement(AttentionAssessmentDetail, { assessment: row, onClose() {} }));
  assert.match(html, /<blockquote>TEST ONLY source excerpt &lt;not markup&gt; &amp; quoted evidence<\/blockquote>/);
  assert.match(html, /Earlier reports: Unknown \/ not supplied/);
  assert.match(html, /New information<\/dt><dd>Unknown/); assert.match(html, /Materiality<\/dt><dd>Unknown/);
});

test('original score precision and real zero values remain distinct from unknown', () => {
  const row = emergingAttentionFixture().ranking[0];
  row.jev.scores.meaningful = 0.9123456789; row.jev.scores.contradiction = null;
  row.emerging.new_information = 0; row.emerging.materiality = 0;
  row.emerging.latency.publication_to_collection_ms = 0;
  const html = renderToStaticMarkup(createElement(AttentionAssessmentDetail, { assessment: row, onClose() {} }));
  assert.match(html, /Original Jev scores: meaningful 0\.9123456789/);
  assert.match(html, /contradiction Unknown/); assert.match(html, /New information<\/dt><dd>0/);
  assert.match(html, /0\/4 · routine/); assert.match(html, /Publication → collection: 0 s/);
});

test('optional prospective summary reports bounded counts without manufacturing performance', () => {
  const data = emergingAttentionFixture(), html = render(data);
  for (const text of ['Prospective tracking summary', 'Tracking started: Unknown', '7 days', 'Entries: 5', 'Qualifying: 2', 'Nonqualifying: 3', 'Initial all-event cohort — Outcomes observed: 0 · Pending: 4 · Missing: 1', 'First-qualification cohort — Outcomes observed: 0 · Pending: 2 · Missing: 0', 'References and outcome clocks start at first qualification, not an earlier rejected assessment', 'Top-3 ranking comparison', 'Same evaluated batch only', 'Paired entries: 0 · Censored entries: 2', 'Mean paired ranking lead: Unknown', 'Only paired, uncensored entries contribute', 'not a public-information lead measurement', 'Reviewed: 0 · Labeled false alerts: 0 · Unreviewed: 2', 'No reviewed labels; no rate available']) assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /accuracy|profit|false.alert rate|win rate/i);
  assert.doesNotMatch(render(attentionFixture()), /Prospective tracking summary|Emerging evidence/);
});

test('worker-global rollup retains its original snapshot time and counts across workspace filters and page clocks', () => {
  const data = emergingAttentionFixture();
  data.ranking.push({ ...emergingAttentionFixture('crypto').ranking[0], id: 'TEST_ONLY_crypto' });
  Object.assign(data.evaluation, { scope: 'all_assets', as_of: '2026-11-29T09:17:00.000Z', entries: 137, qualifying: 37, nonqualifying: 100 });
  const original = structuredClone(data);
  const displayTime = value => new Date(value).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' });
  const summary = html => {
    const match = html.match(/<details class="ms-method ms-evaluation">([\s\S]*?)<\/details>/);
    assert.ok(match, 'prospective summary must remain available');
    return match[1];
  };
  let firstSummary;
  for (const asset of ['equity', 'crypto']) {
    for (const pageNow of [now, now + 30000]) {
      const html = render(data, { asset, now: pageNow }), rollup = summary(html);
      assert.equal([...html.matchAll(/data-assessment-id=/g)].length, 1, 'workspace cards still filter to the exact asset class');
      assert.match(rollup, /Global all-assets summary, not filtered to this workspace or selected asset/);
      assert.ok(rollup.includes(`Snapshot as of ${displayTime(data.evaluation.as_of)}`));
      assert.ok(!rollup.includes(`Snapshot as of ${displayTime(new Date(pageNow).toISOString())}`), 'render time must not refresh the saved rollup timestamp');
      assert.ok(!rollup.includes(`Snapshot as of ${displayTime(data.generated_at)}`), 'feed generation time is not the rollup snapshot time');
      assert.match(rollup, /Entries: 137 · Qualifying: 37 · Nonqualifying: 100/);
      assert.match(rollup, /Computed by the background worker, not by this page/);
      assert.doesNotMatch(rollup, /current (?:stock|crypto|workspace) (?:counts|statistics)|filtered (?:stock|crypto) (?:counts|statistics)/i);
      if (firstSummary === undefined) firstSummary = rollup;
      else assert.equal(rollup, firstSummary, 'workspace selection and clock ticks must not relabel or recalculate the global snapshot');
    }
  }
  assert.deepEqual(data, original);
  delete data.evaluation.as_of;
  assert.match(summary(render(data)), /Snapshot as of Unknown/, 'missing snapshot metadata must not fall back to the page clock');
});

test('ranking lead stays scoped to available pairs, and optional cohort fields remain backward compatible', () => {
  const data = emergingAttentionFixture(), comparison = data.evaluation.ranking_comparison;
  comparison.mean_lead_time_ms = 60000;
  assert.match(render(data), /Mean paired ranking lead: Unknown/, 'no pairs cannot yield a numeric lead');
  comparison.paired_entries = 2;
  assert.match(render(data), /Mean paired ranking lead: 60 s/);
  assert.match(render(data), /Only paired, uncensored entries contribute/);
  comparison.mean_lead_time_ms = null;
  assert.match(render(data), /Mean paired ranking lead: Unknown/);
  comparison.mean_lead_time_ms = -2000;
  assert.match(render(data), /Mean paired ranking lead: -2 s/, 'negative differences must retain their sign');
  data.evaluation.false_alert_reviews = { reviewed: 2, false_alerts: 1, unreviewed: 3 };
  assert.match(render(data), /Reviewed: 2 · Labeled false alerts: 1 · Unreviewed: 3/);
  delete data.evaluation.qualified_outcomes; delete data.evaluation.ranking_comparison; delete data.evaluation.false_alert_reviews;
  const legacy = render(data);
  assert.match(legacy, /Initial all-event cohort/);
  assert.doesNotMatch(legacy, /First-qualification cohort|ranking comparison|False-alert reviews|0%/);
});


test('qualified news developments remain discoverable before a measured price move', () => {
  const data = emergingAttentionFixture(); data.ranking[0].market = null;
  data.ranking[0].emerging.market_response = 'unknown'; data.ranking[0].emerging.status = 'developing';
  const html = render(data);
  assert.match(html, /data-assessment-id=/); assert.match(html, /New development/); assert.match(html, /Response: Unknown/);
  data.ranking[0].emerging.qualifies = false;
  assert.doesNotMatch(render(data), /data-assessment-id=/);
});

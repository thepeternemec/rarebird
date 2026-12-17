import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
const require = createRequire(import.meta.url);
const source = readFileSync(new URL('../app/api/markets/judge/route.ts', import.meta.url), 'utf8');
function route(judge) {
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  new Function('module', 'exports', 'require', code)(module, module.exports, name => name === '@rarebird/api' ? { judgeMarketNews: judge } : name === 'next/server' ? { NextResponse: { json: (body, init) => Response.json(body, init) } } : require(name));
  return module.exports.POST;
}
function payload() {
  const at = new Date(Date.now() - 60_000).toISOString(), expires = new Date(Date.now() + 60_000).toISOString();
  return { market: { id: 'btc', question: 'Will Bitcoin cross the target?', description: 'Reference price at deadline.', resolution_truncated: false, outcomes: [{ name: 'Yes', price: .62 }, { name: 'No', price: .38 }], price_state: 'snapshot' }, headlines: [{ report_id: 'r1', title: 'Bitcoin update', source: 'Publisher', url: 'https://example.com/report', published_at: at, expires_at: expires, beat_id: 'btc', ticker: 'BTC', label: 'Bitcoin', asset: 'crypto', scores: { identity: .99, relevance: .9, novelty: .8, materiality: .7 }, model: null, request_hash: null, scored_at: null, priority: 82, attention: { score: 82, finding: 'news_led', what_changed: '', why_now: '', evaluated_at: at, expires_at: expires } }] };
}
const request = body => new Request('https://example.com/api/markets/judge', { method: 'POST', body: JSON.stringify(body) });
test('strict route accepts the actual collected feed context with 0–100 attention and null provenance', async () => {
  let calls = 0;
  const post = route(async body => { calls++; assert.equal(body.headlines[0].attention.score, 82); assert.equal(body.market.price_state, 'snapshot'); return { summary: 'offline' }; });
  assert.equal((await post(request(payload()))).status, 200); assert.equal(calls, 1);
});
test('malformed or stale evidence cannot spend', async () => {
  let calls = 0; const post = route(async () => { calls++; });
  const malformed = [p => p.market.outcomes[0].price = 2, p => p.headlines[0].url = 'javascript:alert(1)', p => p.headlines = Array(7).fill(p.headlines[0]), p => p.headlines[0].scores.identity = .89, p => p.headlines[0].expires_at = new Date(Date.now() - 1).toISOString(), p => p.headlines[0].published_at = new Date(Date.now() + 60_000).toISOString()];
  for (const mutate of malformed) { const body = payload(); mutate(body); assert.equal((await post(request(body))).status, 400); }
  assert.equal(calls, 0);
});
test('cap is 429 and arbitrary provider errors are never echoed', async () => {
  const capped = route(async () => { throw Object.assign(new Error('secret'), { code: 'daily_cap_reached' }); });
  assert.equal((await capped(request(payload()))).status, 429);
  const broken = route(async () => { throw Object.assign(new Error('private provider detail'), { code: 'private_code' }); });
  const result = await broken(request(payload())); assert.equal(result.status, 503); assert.deepEqual(await result.json(), { error: 'typesafe_unavailable' });
});

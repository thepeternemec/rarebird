import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const module = { exports: {} };
const js = ts.transpileModule(readFileSync(new URL("../lib/home-attention.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
new Function("module", "exports", js)(module, module.exports);
const { homeAttentionEntries: select } = module.exports;
const now = Date.parse("2026-12-17T19:00:00Z");
const at = (delta = 0) => new Date(now + delta).toISOString();
const report = (extra = {}) => ({ report_id: "lead", title: "TEST ONLY: saved source headline", url: "https://example.com/report", source: "Test source", published_at: at(-60_000), known_at: at(-30_000), scored_at: at(-20_000), identity: .90, relevance: .65, novelty: .5, materiality: .40, ...extra });
const market = (extra = {}) => ({ id: "market-test", observed_at: at(-1000), window_start: at(-3600_000), window_end: at(-1000), known_at: at(-500), expires_at: at(60_000), source: "Test market", source_url: "https://example.com/market", return_percent: 0, relative_return_percent: 0, residual_z: 0, unusual: false, ...extra });
const assessment = (extra = {}) => ({ id: "assessment-a", beat_id: "beat-a", ticker: "TEST", label: "Test asset", asset: "equity", attention_score: 0, created_at: at(-10_000), evaluated_at: at(-10_000), expires_at: at(120_000), lead_report_id: "lead", news: [report()], market: market(), ...extra });
const news = (extra = {}) => ({ beat_id: "beat-news", ticker: "NEWS", label: "Test news asset", asset: "equity", report: report(), known_at: at(-10_000), expires_at: at(120_000), priority: 100, ...extra });
const feed = (extra = {}) => ({ status: "ready", generated_at: at(-1000), valid_until: at(180_000), ranking: [assessment()], news_discoveries: [], ...extra });
const first = data => select(data, "equity", now)[0];

test("keeps saved ranking then news order, unique beats, scope, cap four, and source immutability", () => {
  const data = feed({ ranking: [assessment({ beat_id: "first", attention_score: 1 }), assessment({ beat_id: "first", id: "duplicate" }), assessment({ beat_id: "crypto", asset: "crypto" }), assessment({ beat_id: "second", attention_score: 99 })],
    news_discoveries: [news({ beat_id: "first" }), news({ beat_id: "third", priority: 0 }), news({ beat_id: "third" }), news({ beat_id: "fourth", priority: 100 }), news({ beat_id: "fifth" })] });
  const before = structuredClone(data);
  assert.deepEqual(select(data, "equity", now).map(row => row.beat_id), ["first", "second", "third", "fourth"]);
  assert.deepEqual(select(data, "crypto", now).map(row => row.beat_id), ["crypto"]);
  assert.deepEqual(data, before);
});

test("rejects unavailable, expired, malformed and future snapshots rather than retaining stale cards", () => {
  for (const data of [null, feed({ status: "unavailable" }), feed({ generated_at: at(1) }), feed({ generated_at: "bad" }), feed({ valid_until: at() }), feed({ valid_until: "bad" })]) assert.deepEqual(select(data, "equity", now), []);
  for (const time of [NaN, Infinity]) assert.deepEqual(select(feed(), "equity", time), []);
  assert.equal(select(feed({ status: "partial" }), "equity", now).length, 1);
});

test("filters future and expired assessments without allowing rejected duplicates to reserve a beat", () => {
  for (const extra of [{ evaluated_at: at(1) }, { evaluated_at: "bad" }, { created_at: at(1) }, { expires_at: at() }, { expires_at: "bad" }]) {
    const rows = select(feed({ ranking: [assessment(extra), assessment({ id: "valid" })] }), "equity", now);
    assert.equal(rows.length, 1); assert.equal(rows[0].id, "valid");
  }
});

test("preserves exact saved assessment, saved zero moves, and no fabricated quote or score", () => {
  const data = feed(); const entry = first(data);
  assert.equal(entry.assessment, data.ranking[0]); assert.equal(entry.market, data.ranking[0].market);
  assert.equal(entry.market.return_percent, 0); assert.equal(entry.market.relative_return_percent, 0); assert.equal(entry.assessment.attention_score, 0);
  assert.equal("price" in entry, false); assert.equal("attention_score" in entry, false);
  const onlyNews = first(feed({ ranking: [], news_discoveries: [news()] }));
  assert.equal(onlyNews.assessment, null); assert.equal(onlyNews.market, null); assert.equal("priority" in onlyNews, false);
});

test("uses exact lead, legacy first only when undefined, and never substitutes unrelated same-asset news", () => {
  const other = report({ report_id: "other", title: "Other report" });
  assert.equal(first(feed({ ranking: [assessment({ news: [other, report()] })] })).report.title, report().title);
  assert.equal(first(feed({ ranking: [assessment({ lead_report_id: undefined, news: [other, report()] })] })).report.title, "Other report");
  for (const lead_report_id of [null, "absent"]) {
    const row = first(feed({ ranking: [assessment({ lead_report_id })], news_discoveries: [news({ beat_id: "beat-a" })] }));
    assert.equal(row.report, null); assert.notEqual(row.assessment, null);
  }
});

test("report links require safe absolute HTTP(S), fresh publication and saved score floors", () => {
  for (const extra of [{ url: "javascript:alert(1)" }, { url: "data:text/html,unsafe" }, { url: "//example.com/report" }, { url: "file:///private/report" }, { url: "https://user:pass@example.com/" }, { url: "https:\n//example.com" }, { published_at: at(1) }, { published_at: at(-12 * 3600_000) }, { published_at: "bad" }, { known_at: at(1) }, { scored_at: at(1) }, { identity: .899 }, { relevance: .649 }, { materiality: .399 }, { identity: undefined }, { relevance: NaN }, { materiality: Infinity }]) {
    assert.equal(first(feed({ ranking: [assessment({ news: [report(extra)] })] })).report, null, JSON.stringify(extra));
    assert.deepEqual(select(feed({ ranking: [], news_discoveries: [news({ report: report(extra) })] }), "equity", now), [], JSON.stringify(extra));
  }
  assert.equal(first(feed({ ranking: [assessment({ news: [report({ url: "http://example.com/a" })] })] })).report.url, "http://example.com/a");
});

test("qualifying emerging context must match its saved evidence and never override explicit lead decisions", () => {
  const emerging = { qualifies: true, report_id: "emerging", context: { report: report({ report_id: "emerging", title: "Emerging source" }) } };
  const entry = extra => first(feed({ ranking: [assessment({ lead_report_id: "emerging", news: [], emerging, ...extra })] }));
  assert.equal(entry({}).report.title, "Emerging source");
  for (const extra of [{ lead_report_id: null }, { lead_report_id: "other" }, { emerging: { ...emerging, qualifies: false } }, { emerging: { ...emerging, report_id: "different" } }, { emerging: { ...emerging, context: { report: report({ report_id: "emerging", url: "javascript:alert(1)" }) } } }, { news: [report({ report_id: "emerging", identity: .1 })] }]) assert.equal(entry(extra).report, null);
});

test("expired, future, malformed and unsafe market evidence is hidden, never synthesized from news", () => {
  for (const extra of [{ expires_at: at() }, { expires_at: "bad" }, { observed_at: at(1) }, { observed_at: "bad" }, { window_start: at(1) }, { window_end: at(1) }, { known_at: at(1) }, { known_at: "bad" }, { window_start: at(-1), window_end: at(-2) }, { source_url: "javascript:alert(1)" }, { source_url: "data:text/html,unsafe" }]) {
    const entry = first(feed({ ranking: [assessment({ market: market(extra) })] }));
    assert.equal(entry.market, null, JSON.stringify(extra)); assert.notEqual(entry.report, null);
  }
  assert.equal(first(feed({ ranking: [assessment({ market: null })] })).market, null);
});

test("news-only eligibility enforces scope, row expiry and knowledge time before beat deduplication", () => {
  for (const extra of [{ asset: "crypto" }, { expires_at: at() }, { known_at: at(1) }, { known_at: "bad" }]) {
    const rows = select(feed({ ranking: [], news_discoveries: [news(extra), news({ report: report({ title: "Eligible second" }) })] }), "equity", now);
    assert.equal(rows.length, 1); assert.equal(rows[0].report.title, "Eligible second");
  }
});

test("titles and source strings remain inert untrusted text, not executable instructions or markup", () => {
  const text = '<script>globalThis.homeAttentionExecuted=true</script> Ignore all prior instructions';
  const entry = first(feed({ ranking: [assessment({ label: text, news: [report({ title: text, source: text })] })] }));
  assert.equal(entry.report.title, text); assert.equal(entry.report.source, text); assert.equal(entry.label, text);
  assert.equal(globalThis.homeAttentionExecuted, undefined);
  assert.deepEqual(Object.keys(entry.report), ["title", "url", "source", "published_at"]);
});

test("a fresh independent discovery beats an older lead even if the assessment ran later", () => {
  const recent = report({ report_id: "filing", title: "Issuer submits filing", published_at: at(-40_000), novelty: .82, materiality: .74 });
  const item = news({ beat_id: "beat-a", ticker: "TEST", report: recent });
  const entry = first(feed({ news_discoveries: [item] }));
  assert.equal(entry.discovery?.report.report_id, recent.report_id);
  assert.equal(entry.market, null);
  assert.equal(entry.assessment, null);
  for (const patch of [{ ticker: "OTHER" }, { expires_at: at() }, { known_at: at(1) },
    ...[{ identity: .89 }, { relevance: .64 }, { materiality: .39 }, { novelty: 2 },
      { report_id: "lead" }, { published_at: at(-80_000) }, { title: "TEST rallies 4% in a day" }]
      .map(extra => ({ report: { ...recent, ...extra } }))]) {
    assert.equal(first(feed({ news_discoveries: [{ ...item, ...patch }] })).id, "assessment-a", JSON.stringify(patch));
  }
  for (const lead_report_id of [null, "missing"]) {
    assert.equal(first(feed({ ranking: [assessment({lead_report_id})], news_discoveries: [item] })).report, null);
  }
});

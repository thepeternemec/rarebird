import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
function load(path, dependencies = {}, globals = {}) {
  const module = { exports: {} };
  const js = ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  new Function("module", "exports", "require", ...Object.keys(globals), js)(module, module.exports, name => name in dependencies ? dependencies[name] : name.endsWith(".css") ? {} : require(name), ...Object.values(globals));
  return module.exports;
}
const evidence = load("../lib/prediction-evidence.ts");
const helpers = load("../lib/home-polymarket.ts", { "./prediction-evidence": evidence });
const workspace = load("../lib/market-workspace.ts", { "./prediction-evidence": evidence });
const now = Date.parse("2026-12-17T19:00:00Z");
class Clock extends Date { static now() { return now; } }
const market = (extra = {}) => ({ id: "test-market", slug: "specific", event_slug: "parent", question: "TEST ONLY: Will the test event happen?", active: true, closed: false, archived: false, accepting_orders: true,
  outcomes: [{ name: "Yes", price: .62 }, { name: "No", price: .38 }], end_date: "2027-01-01T00:00:00Z", volume_24h: 12500, price_change_1d: .02, ...extra });
const elements = node => Array.isArray(node) ? node.flatMap(elements) : node && typeof node === "object" ? [node, ...elements(node.props?.children)] : [];
function harness(initial = [null, true, 0], fetcher = async () => { throw new Error("No network in markup tests"); }) {
  const states = [...initial], effects = [], timers = [];
  let slot = 0;
  const react = { ...require("react"), useState(value) { const index = slot++; if (!(index in states)) states[index] = value; return [states[index], value => { states[index] = typeof value === "function" ? value(states[index]) : value; }]; }, useEffect(effect) { effects.push(effect); } };
  const Component = load("../components/site/home-polymarket-feed.tsx", { react, "@/lib/market-workspace": workspace, "@/lib/home-polymarket": helpers, "@/lib/prediction-evidence": evidence }, {
    Date: Clock, document: { addEventListener() {}, removeEventListener() {} }, fetch: fetcher, window: { setTimeout(fn, delay) { timers.push({ fn, delay }); return timers.length; }, clearTimeout() {} },
  }).default;
  return { states, effects, timers, render() { slot = 0; const wrapper = Component(); const node = wrapper.type(wrapper.props); return { node, tree: elements(node), html: renderToStaticMarkup(node) }; } };
}
const loaded = markets => [{ markets, loadedAt: now, polyFailed: false }, false, 0];

test("landing selection is bounded, deduplicated, volume-ordered and does not mutate source markets", () => {
  const rows = Array.from({ length: 15 }, (_, i) => market({ id: `m-${i}`, volume_24h: i }));
  const before = structuredClone(rows);
  assert.deepEqual(helpers.homePolymarketMarkets([...rows, rows[0]], now).map(m => m.id), [14, 13, 12, 11, 10, 9, 8, 7].map(i => `m-${i}`));
  assert.deepEqual(rows, before);
});
test("closed, expired, archived, unknown-active, nontrading and malformed markets never become cards", () => {
  for (const extra of [{ closed: true }, { active: null }, { active: false }, { archived: true }, { accepting_orders: false }, { end_date: new Date(now).toISOString() }, { end_date: "invalid" }, { slug: " " }, { question: "" }, { outcomes: [] }, { outcomes: [{ name: "Yes", price: NaN }, { name: "No", price: .4 }] }, { outcomes: [{ name: "Yes", price: 1.01 }, { name: "No", price: .4 }] }]) assert.deepEqual(helpers.homePolymarketMarkets([market(extra)], now), []);
});
test("outcome prices and changes preserve zero, nonbinary labels and absolute percentage-point units", () => {
  assert.equal(helpers.marketChange(.02), "+2.0 pp"); assert.equal(helpers.marketChange(-.031), "-3.1 pp"); assert.equal(helpers.marketChange(0), "0.0 pp");
  for (const value of [null, NaN, Infinity, 2]) assert.equal(helpers.marketChange(value), "—");
  assert.equal(helpers.marketVolume(0), "$0"); assert.equal(helpers.marketVolume(null), "—"); assert.equal(helpers.marketVolume(-1), "—");
  const row = market({ outcomes: [{ name: "Team Alpha", price: 0 }, { name: "Team Beta", price: 1 }] });
  const { html } = harness(loaded([row])).render();
  assert.match(html, /Team Alpha/); assert.match(html, /<strong>0<span>%/); assert.doesNotMatch(html, /chance|forecast score|winning/);
});
test("real card links preserve exact event and contract; headings and prices are escaped", () => {
  const { html } = harness(loaded([market({ question: "TEST <script>not trusted</script>" })])).render();
  assert.match(html, /https:\/\/polymarket.com\/event\/parent\/specific/); assert.match(html, /target="_blank" rel="noopener noreferrer"/);
  assert.match(html, /&lt;script&gt;/); assert.doesNotMatch(html, /<script>/); assert.match(html, /62<span>%/); assert.match(html, /\+2.0 pp/);
  assert.match(html, /shared 5-minute cache/); assert.match(html, /Snapshot loaded/); assert.match(html, /19:00 UTC/);
});
test("loading, unavailable and empty states never substitute fictional odds", () => {
  const loading = harness().render().html;
  assert.match(loading, /Reading Polymarket/); assert.equal((loading.match(/class="pm-market-skeleton"/g) ?? []).length, 4); assert.doesNotMatch(loading, /class="pm-market-card"/);
  const failed = harness([null, false, 0]).render().html;
  assert.match(failed, /Feed unavailable/); assert.match(failed, /no sample odds are shown/); assert.doesNotMatch(failed, /class="pm-market-card"/);
  const empty = harness(loaded([])).render().html;
  assert.match(empty, /No open markets in this snapshot/); assert.match(empty, /not a full-market search/);
});
test("refresh is an explicit local action; stale snapshots are visibly labeled", () => {
  const state = harness(loaded([market()])); const button = state.render().tree.find(n => n.type === "button");
  button.props.onClick(); assert.equal(state.states[2], 1);
  assert.match(harness([{ markets: [market()], loadedAt: now - 300001 }, false, 0]).render().html, /Snapshot may be out of date/);
});
test("mount reads one bounded public snapshot and never invokes news collection or AI", async () => {
  const calls = [], state = harness(undefined, async (...args) => { calls.push(args); return { ok: true, json: async () => ({ markets: [market()] }) }; });
  state.render(); const cleanup = state.effects[0]();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.length, 1); assert.equal(calls[0][0], "/api/markets?include=hyperliquid&view=home"); assert.ok(calls[0][1].signal instanceof AbortSignal);
  assert.equal(state.states[1], false); assert.equal(state.states[0].markets.length, 1); assert.match(state.render().html, /Snapshot loaded/);
  cleanup(); assert.equal(calls[0][1].signal.aborted, true);
});
test("failed reads and malformed responses show unavailability rather than keeping old prices", async () => {
  for (const response of [{ ok: false }, { ok: true, json: async () => ({ wrong: [] }) }]) {
    const state = harness(loaded([market()]), async () => response); state.render(); state.effects[0](); await new Promise(resolve => setImmediate(resolve));
    assert.equal(state.states[0], null); assert.match(state.render().html, /Feed unavailable/); assert.equal(state.states[1], false);
  }
});
test("unmount aborts in-flight reads and local expiry only changes the status", async () => {
  let finish;
  const state = harness(undefined, () => new Promise(resolve => { finish = resolve; })); state.render(); const cleanup = state.effects[0](); cleanup();
  finish({ ok: true, json: async () => ({ markets: [market()] }) }); await new Promise(resolve => setImmediate(resolve)); assert.equal(state.states[0], null);
  const fresh = harness(loaded([market()])); fresh.render(); const clear = fresh.effects[1](); assert.equal(fresh.timers[0].delay, 300000); fresh.timers[0].fn(); assert.equal(fresh.states[3], 1); clear();
});
test("clouds use CSS without extra reads or frame loops and prediction cards use the existing snapshot", () => {
  const page = read("../app/(site)/page.tsx");
  const sky = read("../components/site/flight-sky.tsx") + read("../components/site/cloud-layers.tsx");
  const css = read("../components/site/flight-sky.css");
  assert.match(css, /cumulus\.webp/);
  assert.doesNotMatch(page + sky, /HeroDots|rarebird-prism|signal-terrain|TerrainMotion|<canvas/);
  assert.doesNotMatch(sky, /fetch\(|setInterval|requestAnimationFrame|\/api\//);
  const component = read("../components/site/home-signals.tsx");
  assert.equal(component.match(/useOpeningSnapshot\(/g)?.length, 1);
  assert.doesNotMatch(component, /fetch\(|setInterval|\/api\//);
  const deck = read("../components/site/market-picks.tsx");
  assert.doesNotMatch(deck, /fetch\(|setInterval|\/api\//);
  assert.match(component, /marketPicks\(sources\?\.markets/);
  assert.match(css, /prefers-reduced-motion: no-preference[\s\S]*animation:\s*cloud-drift/);
  assert.doesNotMatch(css, /animation:(?![^;{}]*cloud-drift)[^;{}]*infinite/);
  assert.doesNotMatch(read("../components/site/home-polymarket-feed.tsx"), /setInterval|\/api\/markets\/judge|\/api\/markets\/news/);
});

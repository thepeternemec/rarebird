import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import ts from "typescript";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const evidenceSource = read("../lib/prediction-evidence.ts");
const js = ts.transpileModule(evidenceSource, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const module = { exports: {} };
new Function("module", "exports", js)(module, module.exports);
const { collectedPredictionEvidence, predictionCandidates, predictionAttentionStories } = module.exports;
const require = createRequire(import.meta.url);
function loadFeed(react = require("react")) {
  const source = read("../components/site/prediction-attention-feed.tsx");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const component = { exports: {} };
  const dependencies = name => {
    if (name.endsWith(".css")) return {};
    if (name === "react") return react;
    if (name === "lucide-react") return { ArrowDown: () => null, ArrowUpRight: () => null, Pause: () => null, Play: () => null };
    if (name === "@/lib/workspace-links") return { workspaceAssetHref: id => `/app/asset/${id}` };
    if (name === "./trader-evidence-panel") return { traderTime: value => value ?? "Unavailable" };
    return require(name);
  };
  new Function("module", "exports", "require", compiled)(component, component.exports, dependencies);
  return component.exports.PredictionAttentionFeed;
}
function renderFeed(props) {
  return renderToStaticMarkup(createElement(loadFeed(), { stories: [], feedState: "ready", marketState: "ready", onOpen() {}, ...props }));
}
const renderedCards = html => [...html.matchAll(/<article\b([^>]*)>([\s\S]*?)<\/article>/g)].map(([, attributes, body]) => ({ attributes, body }));
const elements = node => Array.isArray(node) ? node.flatMap(elements) : node && typeof node === "object" ? [node, ...elements(node.props?.children)] : [];
const now = Date.parse("2026-12-17T12:00:00Z"), hour = 3_600_000;
const iso = delta => new Date(now + delta).toISOString();
const report = (id, extra = {}) => ({ report_id: id, title: `TEST ONLY: ${id}`, source: "TEST publisher", url: `https://example.com/${id}`, published_at: iso(-60_000),
  identity: .99, relevance: .9, novelty: .8, materiality: .7, product: .6, recency_weight: 1, contribution: .6, cluster_reports: 1, model: "saved-report-model", request_hash: `saved-${id}`, scored_at: iso(-60_000), ...extra });
const discovery = (id, extra = {}) => ({ beat_id: "b_06c91290de1c", ticker: "BTC", label: "Bitcoin", asset: "crypto", known_at: iso(-60_000), expires_at: iso(hour),
  priority: 82, score_kind: "heuristic_evidence_priority_not_probability", report: report(id), ...extra });
const feed = (extra = {}) => ({ status: "ready", generated_at: iso(-60_000), valid_until: iso(hour), policy: "combined-asset-attention", version: "1", ranking: [],
  news_discoveries: [discovery("first"), discovery("second", { priority: 70 })],
  coverage: { candidate_assets: 1, evaluated_assets: 0, market_assets: 1, news_assets: 1, excluded_assets: 0, truncated: false, worker_status: "ready", worker_last_success_at: iso(-60_000) }, limitations: [], ...extra });
const market = (id = "btc", extra = {}) => ({ id, question: "Will Bitcoin reach the target?", slug: id, category: "Crypto", outcomes: [{ name: "Yes", price: .62 }, { name: "No", price: .38 }],
  volume_24h: 25000, liquidity: 8000, price_change_1d: .02, best_bid: .61, best_ask: .63, description: "Reference price at the deadline.", end_date: null, resolution_source: "Reference exchange", ...extra });

test("attention cards are story-first: unique source reports with all original asset contexts and contract ids", () => {
  const [first, second] = collectedPredictionEvidence(feed(), now);
  const shared = { ...first, beat_id: "b_eth", ticker: "ETH", label: "Ethereum", attention: { score: 78, finding: "news_only", what_changed: "Saved ETH change", why_now: "Saved ETH timing", evaluated_at: iso(-1000), expires_at: iso(hour) } };
  const btc = market(), eth = market("eth", { question: "Will Ethereum reach the target?" });
  const evidence = [first, shared, first, second];
  const rows = [{ market: btc, stories: [first, first, second] }, { market: eth, stories: [shared] }, { market: btc, stories: [first] }];
  const before = structuredClone({ evidence, rows });
  const cards = predictionAttentionStories(rows, evidence);
  assert.deepEqual(cards.map(card => card.report_id), ["first", "second"]);
  assert.deepEqual(cards[0].contexts.map(context => context.beat_id), [first.beat_id, "b_eth"]);
  assert.deepEqual(cards[0].contracts.map(contract => contract.id), ["btc", "eth"]);
  assert.deepEqual(cards[1].contracts.map(contract => contract.id), ["btc"]);
  for (const key of ["title", "url", "source", "published_at"]) assert.equal(cards[0][key], first[key]);
  assert.equal(cards[0].contexts[0].attention, null, "report scores are not a fabricated combined attention assessment");
  assert.deepEqual(cards[0].contexts[1].attention, shared.attention);
  assert.deepEqual({ evidence, rows }, before, "grouping must not alter the shared evidence or contract rows");
});

test("reports without contract overlap remain visible and grouping has no arbitrary card cap", () => {
  const evidence = collectedPredictionEvidence(feed({ news_discoveries: Array.from({ length: 12 }, (_, i) => discovery(`story-${i}`)) }), now);
  const cards = predictionAttentionStories([], evidence);
  assert.equal(cards.length, 12);
  assert.deepEqual(cards.map(card => card.report_id), evidence.map(row => row.report_id));
  assert.ok(cards.every(card => card.contracts.length === 0 && card.contexts.length === 1));
  assert.deepEqual(predictionAttentionStories([], []), []);
});

test("openable candidate stories come first without re-ranking saved attention within either group", () => {
  const evidence = collectedPredictionEvidence(feed({ news_discoveries: [
    discovery("unmatched-high", { priority: 99 }), discovery("candidate-high", { priority: 80 }),
    discovery("unmatched-low", { priority: 70 }), discovery("candidate-low", { priority: 40 }),
  ] }), now);
  const before = structuredClone(evidence);
  const candidates = evidence.filter(row => row.report_id.startsWith("candidate-"));
  const cards = predictionAttentionStories([{ market: market(), stories: candidates }], evidence);
  assert.deepEqual(cards.map(card => card.report_id), ["candidate-high", "candidate-low", "unmatched-high", "unmatched-low"]);
  assert.deepEqual(evidence, before, "candidate availability is not a new attention or contract-fit score");
});

test("a rejected or stale candidate copy cannot acquire a contract through a shared report id", () => {
  const [accepted] = collectedPredictionEvidence(feed(), now);
  const invalidCopies = [{ ...accepted, beat_id: "b_other" }, { ...accepted, expires_at: iso(-1) }];
  const cards = predictionAttentionStories(invalidCopies.map(story => ({ market: market(), stories: [story] })), [accepted]);
  assert.equal(cards.length, 1);
  assert.deepEqual(cards[0].contracts, []);
});

test("expired or rejected evidence cannot create source cards or candidate contracts", () => {
  for (const original of [feed({ valid_until: iso(0) }), feed({ news_discoveries: [discovery("expired", { expires_at: iso(-1) })] }), feed({ news_discoveries: [discovery("rejected", { report: report("rejected", { relevance: .64 }) })] })]) {
    const evidence = collectedPredictionEvidence(original, now);
    const rows = [{ market: market(), stories: predictionCandidates(market(), evidence) }];
    assert.deepEqual(predictionAttentionStories(rows, evidence), []);
  }
});

test("rendered cards expose actual headlines, provenance and saved asset context, including honest missing-context labels", () => {
  const [first, second] = collectedPredictionEvidence(feed(), now);
  first.attention = { score: 78, finding: "news_only", what_changed: "Saved BTC change", why_now: "Saved BTC timing", evaluated_at: iso(-1000), expires_at: iso(hour) };
  const stories = predictionAttentionStories([{ market: market(), stories: [first] }], [first, second]);
  let opens = 0;
  const html = renderFeed({ stories, onOpen() { opens++; } });
  assert.equal(opens, 0, "rendering the feed cannot open or analyze a candidate automatically");
  assert.match(html, /aria-label="Market attention"/);
  assert.match(html, /href="https:\/\/example\.com\/first"[^>]*>TEST ONLY: first/);
  assert.equal((html.match(/href="https:\/\/example\.com\/first"/g) ?? []).length, 6, "visual copies fill both loop groups");
  assert.equal((html.match(/data-report-id="first"/g) ?? []).length, 1, "only the original story has accessible report identity");
  assert.match(html, /TEST publisher/);
  assert.match(html, /datetime="2026-12-17T11:59:00\.000Z"/i);
  assert.match(html, /Saved BTC attention context/);
  assert.match(html, /Saved BTC change/);
  assert.match(html, /Saved BTC timing/);
  assert.match(html, /Attention not assessed/);
  assert.match(html, /No saved change summary/);
  assert.match(html, /Open candidate contract: Will Bitcoin reach the target\?/);
  assert.match(html, /Market fit not checked/);
  assert.match(html, /No candidate contract in the loaded snapshot/);
  assert.doesNotMatch(html, /Check market fit|AI-linked|screened against Polymarket/);
});

test("marquee has equal groups and a unique accessible original for every story at small and large feed sizes", () => {
  for (const size of [1, 2, 7, 12]) {
    const evidence = collectedPredictionEvidence(feed({ news_discoveries: Array.from({ length: size }, (_, i) => discovery(`loop-${i}`)) }), now);
    const stories = predictionAttentionStories([], evidence);
    const html = renderFeed({ stories });
    const length = Math.max(6, size);
    assert.match(html, /class="ha-marquee prediction-attention-marquee" data-paused="false"/);
    assert.match(html, new RegExp(`class="ha-track" style="animation-duration:${length * 10}s"`));
    const groups = html.split(/<ul class="ha-group prediction-attention-cards(?: ha-group-copy)?"[^>]*>/).slice(1);
    assert.equal(groups.length, 2);
    assert.equal(renderedCards(groups[0]).length, length);
    assert.equal(renderedCards(groups[1]).length, length);
    assert.match(html, /class="ha-group prediction-attention-cards ha-group-copy" aria-hidden="true"/);
    assert.equal((html.match(/class="ha-repeat" aria-hidden="true"/g) ?? []).length, length - size);
    const originals = renderedCards(html).filter(card => /data-report-id=/.test(card.attributes));
    assert.equal(originals.length, size);
    assert.deepEqual(originals.map(card => /data-report-id="([^"]+)"/.exec(card.attributes)[1]), stories.map(story => story.report_id));
    assert.match(html, new RegExp(`${size} stories · 0 candidate contracts`), "visual padding does not inflate the story count");
  }
});

test("visual copies remove every source, context, detail and contract control from the tab order", () => {
  const [first, second] = collectedPredictionEvidence(feed(), now);
  const shared = { ...first, beat_id: "b_eth", ticker: "ETH", label: "Ethereum" };
  const rows = Array.from({ length: 3 }, (_, i) => ({ market: market(`contract-${i}`), stories: [first] }));
  const html = renderFeed({ stories: predictionAttentionStories(rows, [first, shared, second]) });
  const originals = renderedCards(html).filter(card => /data-report-id=/.test(card.attributes));
  const copies = renderedCards(html).filter(card => !/data-report-id=/.test(card.attributes));
  assert.equal(originals.length, 2);
  assert.equal(copies.length, 10);
  assert.match(html, /2 stories · 3 candidate contracts/, "copies must not inflate contract counts");
  assert.match(originals[0].body, /1 more saved asset context/);
  assert.match(originals[0].body, /Show 1 more candidate contracts/);
  for (const { body } of copies) {
    const controls = [...body.matchAll(/<(a|button|summary)\b([^>]*)>/g)];
    assert.ok(controls.length >= 3, "exercise source link, asset link and provenance summary in every copy");
    for (const [, tag, attributes] of controls) assert.match(attributes, /\btabindex="-1"/, `duplicate ${tag} cannot be a keyboard stop`);
  }
  for (const { body } of originals) assert.doesNotMatch(body, /\btabindex="-1"/, "original source and candidate controls stay keyboard-accessible");
});

test("Pause/Resume and pointer interaction update only local marquee state without opening a candidate", () => {
  const stories = predictionAttentionStories([], collectedPredictionEvidence(feed(), now));
  let paused = false, opens = 0;
  const Component = loadFeed({ ...require("react"), useState: initial => {
    assert.equal(initial, false);
    return [paused, value => { paused = typeof value === "function" ? value(paused) : value; }];
  } });
  const current = () => {
    const tree = elements(Component({ stories, feedState: "ready", marketState: "ready", onOpen() { opens++; } }));
    return { toggle: tree.find(node => node.props?.className === "ha-motion-toggle"), marquee: tree.find(node => node.props?.className === "ha-marquee prediction-attention-marquee") };
  };
  let state = current();
  assert.equal(state.toggle.props["aria-label"], "Pause attention feed");
  assert.equal(state.toggle.props["aria-pressed"], false);
  assert.equal(state.marquee.props["data-paused"], "false");
  state.toggle.props.onClick();
  state = current();
  assert.equal(state.toggle.props["aria-label"], "Resume attention feed");
  assert.equal(state.toggle.props["aria-pressed"], true);
  assert.equal(state.marquee.props["data-paused"], "true");
  state.toggle.props.onClick();
  state = current();
  assert.equal(state.marquee.props["data-paused"], "false");
  state.marquee.props.onPointerDownCapture();
  state = current();
  assert.equal(state.marquee.props["data-paused"], "true", "pointer controls must stop moving before the click");
  assert.equal(state.toggle.props["aria-label"], "Resume attention feed");
  assert.equal(opens, 0, "motion controls do not inspect or analyze a contract");
});

test("prediction marquee reuses the shared leftward loop, hover pause, keyboard-static and reduced-motion safeguards", () => {
  const source = read("../components/site/prediction-attention-feed.tsx");
  const css = read("../components/site/home-attention-preview.css");
  assert.match(source, /import ["']\.\/home-attention-preview\.css["']/);
  assert.match(css, /\.ha-track\s*\{[^}]*animation:\s*ha-roll-left\s+60s\s+linear\s+infinite/);
  assert.match(css, /@keyframes ha-roll-left\s*\{[^}]*translateX\(0\)[\s\S]*?translateX\(-50%\)/);
  assert.match(css, /\.ha-marquee\[data-paused="true"\] \.ha-track\s*\{\s*animation-play-state:\s*paused/);
  assert.match(css, /@media \(hover: hover\)\s*\{\s*\.ha-marquee:hover \.ha-track\s*\{\s*animation-play-state:\s*paused/);
  assert.match(css, /\.ha-marquee:has\(:focus-visible\)\s*\{\s*overflow-x:\s*auto/);
  assert.match(css, /\.ha-marquee:has\(:focus-visible\) \.ha-track\s*\{\s*animation:\s*none;\s*transform:\s*none/);
  assert.match(css, /\.ha-marquee:has\(:focus-visible\) :is\(\.ha-repeat, \.ha-group-copy\)\s*\{\s*display:\s*none/);
  const reducedMotion = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
  assert.match(reducedMotion, /\.ha-marquee\s*\{\s*overflow-x:\s*auto/);
  assert.match(reducedMotion, /\.ha-track\s*\{\s*animation:\s*none;\s*transform:\s*none/);
  assert.match(reducedMotion, /\.ha-repeat, \.ha-group-copy, \.ha-motion-toggle\s*\{\s*display:\s*none/);
});

test("empty and unavailable feed states never render substitute stories or contract controls", () => {
  for (const feedState of ["ready", "loading", "error"]) {
    const html = renderFeed({ feedState });
    assert.doesNotMatch(html, /data-report-id=|Open candidate contract:|ha-marquee|ha-motion-toggle|animation-duration/);
  }
  assert.match(renderFeed({ feedState: "error" }), /saved news feed is unavailable/);
  assert.match(renderFeed({ feedState: "ready" }), /No unexpired accepted stories/);
});

test("blank saved assessment text is explicitly missing rather than an empty or invented summary", () => {
  const [row] = collectedPredictionEvidence(feed(), now);
  row.attention = { score: 78, finding: "news_only", what_changed: "   ", why_now: "", evaluated_at: iso(-1000), expires_at: iso(hour) };
  const html = renderFeed({ stories: predictionAttentionStories([], [row]) });
  assert.match(html, /No saved change summary/);
  assert.match(html, /Not supplied in the saved assessment/);
  assert.doesNotMatch(html, /<dd>\s*<\/dd>/);
  assert.doesNotMatch(html, /Attention not assessed/, "an existing assessment is not misrepresented as absent");
});

test("attention feed renders saved source and assessment fields without its own network or model effects", () => {
  const source = read("../components/site/prediction-attention-feed.tsx");
  assert.match(source, /\bPredictionAttentionFeed\b/);
  assert.match(source, /aria-label=["']Market attention["']/);
  assert.match(source, /data-report-id=/);
  for (const field of ["title", "url", "source", "published_at", "what_changed", "why_now", "ticker"]) assert.match(source, new RegExp(`\\.${field}\\b`));
  assert.match(source, /Attention not assessed/);
  assert.match(source, /No saved change summary/);
  assert.match(source, /(?:market|contract) fit not checked/i);
  assert.doesNotMatch(source, /\bfetch\s*\(|\buseEffect\s*\(|\bsetInterval\s*\(|\/api\/markets\/judge/);
  const tree = ts.createSourceFile("prediction-attention-feed.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const opens = [];
  const visit = node => { if (ts.isCallExpression(node) && node.expression.getText(tree) === "onOpen") opens.push(node); ts.forEachChild(node, visit); };
  visit(tree);
  assert.ok(opens.some(call => call.arguments.length === 2 && /\.id$/.test(call.arguments[0].getText(tree)) && /\.report_id$/.test(call.arguments[1].getText(tree))), "opening a contract carries its source report id, not just the selected market");
});

test("parent uses the real story feed rather than the previous generic attention banner", () => {
  const source = read("../components/site/signals-view.tsx");
  assert.match(source, /<PredictionAttentionFeed\b/);
  assert.doesNotMatch(source, /The same collected news and asset attention used by Stocks and Crypto, screened against/);
  assert.match(source, /requestedReport/);
});

import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";
import postcss from "postcss";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const base = new URL("../", import.meta.url);
const read = path => readFileSync(new URL(path, base), "utf8");
const require = createRequire(import.meta.url);
function load(source, stubs = {}) {
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } });
  const module = { exports: {} };
  new Function("module", "exports", "require", outputText)(module, module.exports, name => Object.hasOwn(stubs, name) ? stubs[name] : require(name));
  return module.exports;
}
const seo = load(read("lib/seo.ts"));
const icons = load(read("components/site/interface-icons.tsx"));
const ui = load(read("components/site/public-page.tsx"), {
  "./home-navigation": { default: ({ contentId }) => h("nav", { "data-skip-to": contentId }) },
  "./site-footer": { default: () => h("footer") },
  "./feature-strip": load(read("components/site/feature-strip.tsx"), { "./feature-strip.css": {} }),
  "./interface-icons": icons,
});
const attentionSource = read("components/site/home-asset-attention.tsx");
const attention = load(attentionSource, {
  "@/lib/home-attention": load(read("lib/home-attention.ts")),
  "./use-attention-feed": { useAttentionFeed: () => ({ data: null, loading: true, failed: false, now: Date.parse("2026-11-30T15:00:00Z") }) },
  "./home-asset-attention.css": {},
});
const { attentionFixture } = load(read("e2e/attention-fixtures.ts"));
const attentionNow = Date.parse("2026-11-30T15:00:10Z");
const renderAttention = props => renderToStaticMarkup(h(attention.HomeAssetAttentionPanel, { asset: "equity", now: attentionNow, ...props }));

// These source/SSR contracts complement the actual painted browser route matrix.
test("the landing and every public page family compose the same real page primitives", () => {
  for (const path of ["page", "pricing/page", "for-agents/page", "connect/page", "keys/page", "faq/page", "status/page", "market-checks/page", "llms/page", "legal/terms/page", "legal/cookies/page", "docs/layout"]) {
    const source = read(`app/(site)/${path}.tsx`);
    assert.match(source, /<PublicPage\b/, path);
    assert.doesNotMatch(source, /InteriorPage|PageVisual|SignalTiles|className="(?:page-head|intro-grid|docs-head)/, path);
  }
  for (const path of ["docs/page", "docs/quickstart/page", "docs/connect/page", "docs/data/page", "docs/intelligence/page", "docs/try/page"]) {
    assert.match(read(`app/(site)/${path}.tsx`), /<DocsArticle\b/, path);
  }
  for (const path of ["app/(site)/interior.css", "components/site/interior-page.tsx", "components/site/page-visual.tsx", "components/site/signal-tiles.tsx"]) {
    assert.equal(existsSync(new URL(path, base)), false, `${path} must not be resurrected as an override layer`);
  }
  assert.match(read("components/site/ui-motion.tsx"), /usePathname/);
  assert.match(read("components/site/ui-motion.tsx"), /\[pathname\]/);
});

test("the homepage renders genuine Polymarket, stock and crypto loading states and useful links in initial HTML", () => {
  const evidence = load(read("lib/prediction-evidence.ts"));
  const markets = load(read("lib/home-polymarket.ts"), { "./prediction-evidence": evidence });
  const home = load(read("app/(site)/page.tsx"), {
    "@/lib/seo": seo,
    "@/lib/navigation": load(read("lib/navigation.ts")),
    "@/components/site/public-page": ui,
    "@/components/site/brand-mark": load(read("components/site/brand-mark.tsx")),
    "@/components/site/home-polymarket-feed": load(read("components/site/home-polymarket-feed.tsx"), {
      "@/lib/home-polymarket": markets,
      "@/lib/market-workspace": load(read("lib/market-workspace.ts"), { "./prediction-evidence": evidence }),
      "@/lib/prediction-evidence": evidence,
      "./home-polymarket-feed.css": {},
    }),
    "@/components/site/hero-dots": load(read("components/site/hero-dots.tsx")),
    "@/components/site/home-asset-attention": attention,
    "@/components/site/prediction-frontpage": { default: () => h("section", { id: "openings" }, h("h2", null, "What deserves an opening?")) },
    "./rarebird-home.css": {},
  });
  const markup = renderToStaticMarkup(h(home.default));
  assert.match(home.metadata.title, /Prediction Markets/);
  assert.match(home.metadata.description, /TypeSafe AI/);
  assert.equal(home.metadata.openGraph.images[0].url, home.metadata.twitter.images[0].url);
  assert.ok(existsSync(new URL("public" + home.metadata.openGraph.images[0].url, base)));
  assert.match(markup, /href="\/app\/markets"[^>]*>Explore signals/);
  assert.match(markup, /href="\/app\/markets"[^>]*>Explore prediction markets/);
  assert.match(markup, /href="#openings"[^>]*>Open today’s prediction feed/);
  const copy = markup.replace(/<[^>]+>/g, "");
  assert.match(copy, /Questions worth watching\.[\s\S]*Reading Polymarket/);
  assert.match(markup, /shared 5-minute cache/);
  assert.match(markup, /aria-label="Refresh both market feeds"/);
  assert.match(markup, /id="asset-attention"/);
  assert.match(copy, /Stocks and crypto in focus/);
  assert.match(copy, /When Bitcoin moves, do the odds follow\?/);
  assert.doesNotMatch(copy, /100 shares|best ask|average price before fees/i);
  assert.match(markup, /href="#hyperliquid"[^>]*>[\s\S]*Live workspace[\s\S]*Hyperliquid perps/);
  assert.match(markup, /id="hyperliquid"[\s\S]*Hyperliquid · Live workspace[\s\S]*Open Hyperliquid markets/);
  assert.match(markup, /id="hyperliquid"[\s\S]*Reading Hyperliquid/);
  assert.match(markup, /href="\/app\/markets\?venue=hyperliquid"/);
  assert.doesNotMatch(markup + home.metadata.description, /Coming next|Planned integration|plans for Hyperliquid|Read the integration plan/i);
  assert.match(markup, /TypeSafe AI[\s\S]*HIP-4 prediction markets/);
  for (const [asset, label] of [["equity", "Stock"], ["crypto", "Crypto"]]) {
    assert.match(markup, new RegExp(`data-asset="${asset}" data-state="loading"`));
    assert.match(markup, new RegExp(`<h3 id="${asset}-attention-title">${label} attention</h3>`));
    assert.match(markup, new RegExp(`aria-label="Refresh ${label.toLowerCase()} attention"`));
  }
  assert.equal([...markup.matchAll(/Reading feed…/g)].length, 2);
  assert.doesNotMatch(markup, /class="home-attention-card"/);
  assert.match(markup, /href="\/app\/crypto"[^>]*>Explore crypto/);
  assert.match(markup, /aria-label="Pause dot animation" aria-pressed="false"/);
  assert.equal([...markup.matchAll(/<h1\b/g)].length, 1);
  assert.match(markup, /id="home-title" tabindex="-1"/);
  assert.match(markup, /data-skip-to="home-title"/);
  assert.match(markup, /id="openings"/);
  assert.doesNotMatch(markup, /Example data|signal-flight|Leans YES|Crypto signals|pm-market-card/);
  assert.doesNotMatch(markup, /<form|<textarea|data-assessment-id/);
});

test("real asset panels preserve saved scores, observation windows, exact report attribution and asset identity", () => {
  for (const asset of ["equity", "crypto"]) {
    const data = attentionFixture(asset), row = data.ranking[0];
    const html = renderAttention({ asset, data });
    assert.match(html, /data-state="ready"/);
    assert.match(html, /Partial coverage/);
    assert.match(html, /72\.5<small>attention \/100<\/small>/);
    assert.match(html, /\+1\.50%/);
    assert.match(html, /5 min move/);
    assert.match(html, /href="https:\/\/example.test\/report" target="_blank" rel="noopener noreferrer">TEST ONLY publisher/);
    assert.match(html, /TEST ONLY demand update/);
    assert.match(html, /Published <time dateTime="2026-11-30T14:58:00.000Z"/);
    assert.ok(html.includes(`href="/app/${asset === "crypto" ? "crypto" : "stocks"}?beat=${encodeURIComponent(row.beat_id)}#asset-window"`));
    assert.doesNotMatch(html, /\$1\.50|24.hour|72\.5%|No current move measurement/);
  }
});

test("real asset panels honestly distinguish loading, empty, unavailable and expired snapshots", () => {
  const loading = renderAttention({ data: null, loading: true });
  assert.match(loading, /data-state="loading"/);
  assert.match(loading, /Reading feed…/);
  assert.match(loading, /class="home-attention-skeletons" aria-hidden="true"/);
  assert.match(loading, /disabled=""[^>]+aria-label="Refresh stock attention"/);
  const empty = attentionFixture(); empty.ranking = []; empty.status = "empty";
  const emptyHtml = renderAttention({ data: empty });
  assert.match(emptyHtml, /data-state="ready"/);
  assert.match(emptyHtml, /Nothing current in this preview\./);
  assert.match(emptyHtml, /Coverage may be partial/);
  for (const mode of ["failed", "unavailable", "feed-expired", "row-expired", "future", "future-snapshot"]) {
    const data = attentionFixture();
    if (mode === "unavailable") data.status = "unavailable";
    if (mode === "feed-expired") data.valid_until = "2026-11-30T14:59:00Z";
    if (mode === "row-expired") data.ranking[0].expires_at = "2026-11-30T14:59:00Z";
    if (mode === "future") data.ranking[0].evaluated_at = "2026-11-30T15:00:20Z";
    if (mode === "future-snapshot") data.generated_at = "2026-11-30T15:00:20Z";
    const html = renderAttention({ data, failed: mode === "failed" });
    assert.doesNotMatch(html, /class="home-attention-card"|72\.5|\+1\.50%|TEST ONLY demand update/, mode);
    assert.match(html, /unavailable or expired|No unexpired findings/, mode);
  }
});

test("real asset panels label independent reporting news-only without borrowing a priority as attention or inventing prices", () => {
  const data = attentionFixture(), row = data.ranking[0];
  data.ranking = [];
  data.news_discoveries = [{ beat_id: row.beat_id, ticker: row.ticker, label: row.label, asset: row.asset,
    known_at: row.evaluated_at, expires_at: row.expires_at, priority: 40, score_kind: "heuristic_evidence_priority_not_probability",
    report: { ...row.news[0], report_id: "INDEPENDENT", title: "TEST ONLY independent news", model: "TEST_ONLY_model",
      request_hash: "TEST_ONLY_hash", scored_at: row.evaluated_at, product: .67, recency_weight: .99, contribution: .66 } }];
  const html = renderAttention({ data });
  assert.match(html, /News only/);
  assert.match(html, /No current move measurement/);
  assert.match(html, /TEST ONLY independent news/);
  assert.match(html, /href="https:\/\/example.test\/report"/);
  assert.doesNotMatch(html, /72\.5|40<small>|\+1\.50%|data-assessment-id|\$/);
});

test("homepage uses separate expiry-mode saved-feed readers and never asks for inference or collection", () => {
  assert.match(attentionSource, /useAttentionFeed\(asset, revision, "expiry"\)/);
  assert.match(attentionSource, /<AssetFeed asset="equity"\s*\/><AssetFeed asset="crypto"\s*\/>/);
  assert.match(attentionSource, /setRevision\(value => value \+ 1\)/);
  assert.doesNotMatch(attentionSource, /method:\s*["']POST|evaluateTypeSafe|\/cron\/|\/collection/);
  assert.match(read("components/site/use-attention-feed.ts"), /intervalMs: 600_000/);
  const root = postcss.parse(read("components/site/home-asset-attention.css"));
  assert.ok(root.nodes.length > 0);
});

test("shared public composition has one focusable main and hero, native FAQ and linked recessed cards", () => {
  const markup = renderToStaticMarkup(h(ui.PublicPage, { active: "/docs" },
    h(ui.PageHero, { title: "Evidence first.", eyebrow: "Documentation", description: "A real setup guide.", actions: h(ui.PageButton, { href: "/docs/quickstart" }, "Connect") }),
    h(ui.CardTray, { columns: 2 }, h(ui.FeatureCard, { title: "Start here", eyebrow: "01", href: "/docs/quickstart", description: "Keep the sources." })),
    h(ui.PageFAQ, { items: [{ question: "Is this a native disclosure?", answer: "Yes." }] }),
    h(ui.WorkflowRibbon, { orientation: "vertical", steps: [{ title: "Question" }, { title: "Evidence" }] }),
  ));
  assert.equal([...markup.matchAll(/<main\b/g)].length, 1);
  assert.equal([...markup.matchAll(/<h1\b/g)].length, 1);
  assert.match(markup, /id="main-content" tabindex="-1"/);
  assert.match(markup, /data-page-design="enterprise"/);
  assert.match(markup, /data-skip-to="main-content"/);
  assert.match(markup, /rb-page-button--primary/);
  assert.match(markup, /data-card-tray/);
  assert.match(markup, /<a[^>]+rb-feature-card[^>]+href="\/docs\/quickstart"/);
  assert.match(markup, /<details><summary>/);
  assert.match(markup, /rb-workflow-ribbon--vertical/);
  assert.doesNotMatch(markup, /style="[^"]*opacity:0|aria-hidden="true"[^>]*>Evidence first/);
});

test("agent pricing clearly labels proposed rates and never promises active charging", async () => {
  const billing = load(read("lib/pricing.ts"));
  const { default: Pricing } = load(read("app/(site)/pricing/page.tsx"), {
    "@/lib/pricing": billing,
    "@/lib/seo": seo,
    "@/components/site/public-page": ui,
    "@/components/site/access-offer": load(read("components/site/access-offer.ts")),
    "./pricing.css": {},
  });
  const html = renderToStaticMarkup(h(Pricing));
  const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  for (const micro of [billing.PRICE.checkEmpty, billing.PRICE.checkMoved]) assert.ok(text.includes(`$${micro / billing.MICRO_PER_DOLLAR}`));
  assert.ok(text.includes(`$${billing.OPENING_PRICE / billing.MICRO_PER_DOLLAR} per opening`));
  for (const expected of ["Jev", "GPT-6.3 Astra", "The feed is free.", "Billing is not enabled", "One explicit click"]) assert.ok(text.includes(expected), expected);
  for (const expected of ["$0.50 per 1,000 requests", "$4.00 per 1,000 requests", "Planned", "not active charges", "Billing is not enabled"]) assert.ok(text.includes(expected), expected);
  assert.match(html, /id="agents"/);
  assert.doesNotMatch(text, /first metered request starts|12000|1,200 requests/);
});

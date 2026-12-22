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
const sky = load(read("components/site/flight-sky.tsx"), {
  "./cloud-layers": load(read("components/site/cloud-layers.tsx")),
});
const billing = load(read("lib/pricing.ts"));
const { stripeCheckoutUrl } = load(read("lib/stripe-checkout.ts"));
const attentionSource = read("components/site/home-asset-attention.tsx");
const coverage = load(read("lib/news-coverage.ts"));
const attention = load(attentionSource, {
  "@/lib/home-attention": load(read("lib/home-attention.ts")),
  "@/lib/news-coverage": coverage,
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

test("the homepage explains early signals and keeps token announcements out of the hero", () => {
  const home = load(read("app/(site)/page.tsx"), {
    "@/lib/seo": seo,
    "@/lib/pricing": billing,
    "@/lib/navigation": load(read("lib/navigation.ts")),
    "@/components/site/public-page": ui,
    "@/components/site/brand-mark": load(read("components/site/brand-mark.tsx")),
    "@/components/site/flight-sky": sky,
    "@/components/site/home-signals": { default: () => h("section", { id: "openings" }) },
    "./rarebird-home.css": {},
  });
  const markup = renderToStaticMarkup(h(home.default));
  assert.match(home.metadata.title, /Prediction Markets/);
  assert.match(home.metadata.description, /TypeSafe AI/);
  assert.equal(home.metadata.openGraph.images[0].url, home.metadata.twitter.images[0].url);
  assert.ok(existsSync(new URL("public" + home.metadata.openGraph.images[0].url, base)));
  const copy = markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  assert.match(markup, /href="\/app"[^>]*>Explore signals/);
  assert.match(markup, /<section[^>]*id="prediction-engine"[^>]*>.*?How it works/s);
  assert.match(markup, /href="\/app\/markets\?venue=polymarket"/);
  const hero = markup.split("</section>")[0];
  assert.doesNotMatch(hero, /airdrop|token drop|rarebird-prism|flight-coin/i);
  assert.match(hero, /compare Polymarket and Kalshi odds side by side/);
  const faq = markup.split('id="faq"')[1];
  assert.match(faq, /<summary>[^<]*Kalshi/);
  assert.doesNotMatch(faq, /API or MCP|Can I use the feed in my own app/);
  assert.match(markup, /id="airdrop"/);
  assert.match(copy, /Find your edge in prediction markets/);
  assert.match(copy, /Check market fit/);
  assert.match(copy, /Christmas 2026/);
  assert.match(copy, /\$3\.99 \/ month Unlimited app usage starting in 2027/);
  assert.doesNotMatch(copy, /per opening|\$0\.25|one opening|claim now/i);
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
    assert.match(html, /Scoring incomplete/);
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

test("news checks distinguish a capped selection from missing sources, pending scoring and stale data", () => {
  const data = attentionFixture();
  const readCoverage = () => coverage.newsCoverage(data, attentionNow);
  Object.assign(data.coverage, { news_requests: 17, news_succeeded: 17, truncated: true, worker_status: "ready", pending_mappings: 0 });
  assert.equal(readCoverage().summary, "17/17 news checks · Result limit reached");
  assert.match(renderAttention({ data }), /17\/17 news checks · Result limit reached/);
  Object.assign(data.coverage, { news_succeeded: 16, worker_status: "partial", pending_mappings: 4 });
  assert.equal(readCoverage().summary, "16/17 news checks · 4 awaiting scoring · Result limit reached");
  Object.assign(data.coverage, { news_succeeded: 17, truncated: false, worker_status: "ready", pending_mappings: 0 });
  data.status = "ready";
  assert.equal(readCoverage().summary, "17/17 news checks");
  data.status = "empty";
  data.ranking = [];
  assert.equal(readCoverage().current, true);
  assert.equal(readCoverage().summary, "17/17 news checks");
  data.coverage.news_requests = 0;
  assert.equal(readCoverage().counts, null);
  data.coverage.worker_status = "stale";
  assert.equal(readCoverage().summary, "Refresh news");
  data.status = "unavailable";
  assert.equal(readCoverage().summary, "News unavailable");
});

test("news matching separates other markets, selections and paid attempts without a saved result", () => {
  const data = attentionFixture();
  const summary = () => coverage.newsCoverage(data, attentionNow).summary;
  Object.assign(data.coverage, { news_requests: 17, news_succeeded: 17, truncated: true,
    worker_status: "partial", matching_status: "ready", pending_mappings: 0, reserved_unscored: 0, eligible_discoveries: 26 });
  data.news_discoveries = Array.from({length: 10}, () => ({}));
  assert.equal(summary(), "17/17 news checks · 10 of 26 discoveries shown");
  Object.assign(data.coverage, { matching_status: "partial", pending_mappings: 3, reserved_unscored: 1 });
  assert.equal(summary(), "17/17 news checks · 2 awaiting scoring · 1 unscored (no automatic retry) · 10 of 26 discoveries shown");
  Object.assign(data.coverage, { pending_mappings: 1, truncated: false, eligible_discoveries: 10 });
  assert.equal(summary(), "17/17 news checks · 1 unscored (no automatic retry)");
  data.coverage.worker_status = "stale";
  assert.equal(summary(), "Refresh news");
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

test("landing tabs read the same two public snapshots without inference or collection", () => {
  const source = read("components/site/home-signals.tsx");
  const hook = read("components/site/use-opening-snapshot.ts");
  assert.match(source, /useOpeningSnapshot\(revision\)/);
  assert.match(source, /HomeAssetAttentionPanel/);
  assert.match(hook, /include=hyperliquid/);
  assert.match(hook, /attention\?limit=50/);
  assert.doesNotMatch(source + hook, /method:\s*["']POST|evaluateTypeSafe|\/cron\/|\/collection|setInterval/);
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

test("the reader guide leads with three steps and keeps developer endpoints in the reference", () => {
  const article = load(read("components/site/docs-article.tsx"), {
    "./public-page": ui,
    "@/components/site/flight-sky": sky,
    "./docs-side": { default: () => null },
    "./docs-contents": { default: () => null },
    "./docs-page-controls": { DocsBreadcrumb: () => null, DocsPagination: () => null },
  });
  const { default: Docs } = load(read("app/(site)/docs/page.tsx"), {
    "@/lib/seo": seo,
    "@/components/site/docs-article": article,
    "@/components/site/public-page": ui,
  });
  const html = renderToStaticMarkup(h(Docs));
  assert.match(html, /data-scene="cover"/);
  assert.match(html, /href="\/app"[^>]*>Explore signals/);
  assert.match(html, /Open the story.*Compare the timing.*Read the market rules.*For developers/s);
  for (const href of ["/docs/intelligence", "/docs/quickstart", "/docs/try", "/docs/connect#first-rest-requests"]) {
    assert.ok(html.includes('href="' + href + '"'), href);
  }
  assert.doesNotMatch(html, /<pre\b|\/api\/|rarebird_/);
});

function renderPricing(checkout) {
  const { default: Pricing } = load(read("app/(site)/pricing/page.tsx"), {
    "@/lib/pricing": billing,
    "@/lib/stripe-checkout": { stripeCheckoutUrl: () => checkout },
    "@/components/site/flight-sky": sky,
    "@/lib/seo": seo,
    "@/components/site/public-page": ui,
    "./pricing.css": {},
  });
  return renderToStaticMarkup(h(Pricing));
}

test("Stripe checkout requires an explicit launch, a 2027 build and a hosted payment link", () => {
  const launch = Date.UTC(2027, 0, 1);
  const link = "https://buy.stripe.com/AbC123";
  assert.equal(stripeCheckoutUrl("true", link, launch - 1), null);
  for (const flag of ["false", "", "1"]) assert.equal(stripeCheckoutUrl(flag, link, launch), null);
  for (const badLink of [
    "", "http://buy.stripe.com/abc", "https://buy.stripe.com.example.org/abc",
    "https://buy.stripe.com/", link + "/extra", link + "?ref=123", link + "#fragment",
  ]) assert.equal(stripeCheckoutUrl("true", badLink, launch), null, badLink);
  const checkout = stripeCheckoutUrl("true", link, launch);
  assert.equal(checkout, link);
  const html = renderPricing(checkout);
  assert.ok(html.includes('href="' + link + '"'));
  assert.match(html, /Subscribe with Stripe/);
  assert.doesNotMatch(html, /Billing is not enabled|Can I subscribe now/);
});

test("early access has no checkout and developer rates are behind a closed disclosure", () => {
  const html = renderPricing(null);
  assert.match(html, /data-scene="cover"/);
  assert.match(html, /No card needed/);
  assert.doesNotMatch(html, /buy\.stripe\.com|Subscribe with Stripe|<form\b/);
  assert.match(html, /<details class="rb-agent-rates"><summary[^>]*>Developer pricing/);
  const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  for (const micro of [billing.PRICE.checkEmpty, billing.PRICE.checkMoved]) assert.ok(text.includes(`$${micro / billing.MICRO_PER_DOLLAR}`));
  assert.equal(billing.APP_MONTHLY_PRICE, "$3.99");
  for (const expected of ["$3.99 per month", "Unlimited app usage", "Starting in 2027", "shared daily allowance", "Billing is not enabled"]) assert.ok(text.includes(expected), expected);
  assert.doesNotMatch(text, /\$0\.25|per opening|No subscription/);
  for (const expected of ["$0.50 per 1,000 requests", "$4.00 per 1,000 requests", "Planned", "not active charges", "Billing is not enabled"]) assert.ok(text.includes(expected), expected);
  assert.match(html, /id="agents"/);
  assert.doesNotMatch(text, /first metered request starts|12000|1,200 requests/);
});

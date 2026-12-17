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

test("the homepage renders a genuine Polymarket loading state and useful links in the initial HTML", () => {
  const evidence = load(read("lib/prediction-evidence.ts"));
  const markets = load(read("lib/home-polymarket.ts"), { "./prediction-evidence": evidence });
  const home = load(read("app/(site)/page.tsx"), {
    "@/lib/seo": seo,
    "@/lib/navigation": load(read("lib/navigation.ts")),
    "@/components/site/public-page": ui,
    "@/components/site/brand-mark": load(read("components/site/brand-mark.tsx")),
    "@/components/site/home-polymarket-feed": load(read("components/site/home-polymarket-feed.tsx"), {
      "@/lib/home-polymarket": markets,
      "@/lib/prediction-evidence": evidence,
      "./home-polymarket-feed.css": {},
    }),
    "@/components/site/hero-dots": load(read("components/site/hero-dots.tsx")),
    "./rarebird-home.css": {},
  });
  const markup = renderToStaticMarkup(h(home.default));
  assert.match(home.metadata.title, /Prediction Markets/);
  assert.match(home.metadata.description, /TypeSafe AI/);
  assert.equal(home.metadata.openGraph.images[0].url, home.metadata.twitter.images[0].url);
  assert.ok(existsSync(new URL("public" + home.metadata.openGraph.images[0].url, base)));
  assert.match(markup, /href="\/app\/markets"[^>]*>Explore signals/);
  assert.match(markup, /href="\/app\/markets"[^>]*>Explore prediction markets/);
  assert.match(markup, /Questions worth watching\.[\s\S]*Reading Polymarket/);
  assert.match(markup, /Shared 5-minute cache, not streaming quotes/);
  assert.match(markup, /aria-label="Refresh Polymarket feed"/);
  assert.match(markup, /aria-label="Pause dot animation" aria-pressed="false"/);
  assert.equal([...markup.matchAll(/<h1\b/g)].length, 1);
  assert.match(markup, /id="home-title" tabindex="-1"/);
  assert.match(markup, /data-skip-to="home-title"/);
  assert.doesNotMatch(markup, /Example data|signal-flight|Leans YES|Crypto signals|pm-market-card/);
  assert.doesNotMatch(markup, /<form|<textarea|data-assessment-id/);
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
  for (const expected of ["$0.50 per 1,000 requests", "$4.00 per 1,000 requests", "Planned", "not active charges", "Billing is not enabled"]) assert.ok(text.includes(expected), expected);
  assert.match(html, /id="agents"/);
  assert.doesNotMatch(text, /first metered request starts|12000|1,200 requests/);
});

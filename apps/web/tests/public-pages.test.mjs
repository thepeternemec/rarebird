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
const icons = load(read("components/site/interface-icons.tsx"));
const ui = load(read("components/site/public-page.tsx"), {
  "./home-navigation": { default: ({ contentId }) => h("nav", { "data-skip-to": contentId }) },
  "./site-footer": { default: () => h("footer") },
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

test("landing messaging connects real-world feeds to TypeSafe probabilities without claiming unfinished interfaces", async () => {
  const workflow = load(read("components/site/home-workflow.tsx"));
  const narrative = load(read("components/site/enterprise-landing/landing-narrative.tsx"));
  const home = load(read("app/(site)/page.tsx"), {
    "next/navigation": { redirect: () => { throw new Error("Unexpected redirect"); } },
    "@/lib/legacy-market-link": {},
    "@/components/site/public-page": ui,
    "@/components/site/home-workflow": workflow,
    "@/components/site/enterprise-landing/landing-narrative": narrative,
    "@/components/site/site-footer": { default: ({ description }) => h("footer", null, description) },
    "@/components/site/copy-button": { default: ({ label }) => h("button", null, label) },
    "@/components/site/connection-details": { RAREBIRD_MCP_URL: "https://www.rarebird.network/api/mcp" },
    "./rarebird-home.css": {},
  });
  const markup = renderToStaticMarkup(await home.default({ searchParams: Promise.resolve({}) }));
  const text = markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  assert.match(home.metadata.title, /Real-world questions.*TypeSafe AI/);
  assert.match(home.metadata.description, /Real-world feeds, starting with stocks and crypto/);
  assert.match(home.metadata.description, /experimental TypeSafe AI predictions via REST, with source links/);
  assert.match(text, /Real-world questions\. Evidence-led predictions\./);
  assert.match(text, /connect real-world data feeds with questions about what happens next/);
  assert.match(text, /explore a probability with source links/);
  assert.match(text, /Stock and crypto research is available today/);
  assert.match(text, /Experimental predictions use REST; app and agent prediction interfaces are planned/);
  assert.match(text, /Evaluate with TypeSafe AI/);
  assert.match(text, /Built for everyone/);
  assert.match(text, /separate provider credits/);
  assert.match(text, /forecast accuracy is unvalidated/);
  assert.match(text, /automatic outcome resolution is not connected/);
  assert.doesNotMatch(text, /\b\d+(?:\.\d+)?\s*%|No black box|prediction engine for markets/i);
  assert.match(markup, /href="\/app\/stocks"[^>]*>Explore the app/);
  assert.match(markup, /href="\/docs\/quickstart"[^>]*>Connect your agent/);
  assert.match(markup, /id="home-mcp-url"[^>]*value="https:\/\/www\.rarebird\.network\/api\/mcp"/);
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

const apiSource = read("../api/src/lib/key-routes.ts");
const auth = load(apiSource + "\nexport const __presentation = { page, issued, unconfigured };", {
  hono: { Hono: class { get() { return this; } } },
  "@rarebird/db": {},
  "./github.js": {},
}).__presentation;

test("standalone sign-in and error HTML shares the actual web dark/light palette and local fonts", () => {
  const authCss = postcss.parse(auth.unconfigured().match(/<style>([\s\S]*?)<\/style>/)[1]);
  const webCss = postcss.parse(read("app/(site)/design-system.css"));
  const values = (root, selector) => {
    const result = {};
    root.walkRules(rule => { if (rule.selector === selector) rule.walkDecls(d => { result[d.prop] = d.value; }); });
    return result;
  };
  for (const selector of [":root", 'html[data-theme="light"]']) {
    const web = { ...values(webCss, ":root"), ...values(webCss, selector) };
    const standalone = { ...values(authCss, ":root"), ...values(authCss, selector) };
    for (const token of ["--rb-canvas", "--rb-surface", "--rb-wash", "--rb-line", "--rb-ink", "--rb-muted", "--rb-brand", "--rb-action", "--rb-action-ink", "--rb-dot"]) assert.equal(standalone[token], web[token], `${selector} ${token}`);
  }
  assert.match(auth.unconfigured(), /\/fonts\/geist-latin\.woff2/);
  assert.match(auth.unconfigured(), /localStorage.getItem\("rarebird-theme"\)/);
  assert.match(auth.unconfigured(), /class="hero"/);
  assert.match(auth.unconfigured(), /class="panel"/);
});

test("one-time key presentation still escapes untrusted strings and never puts a key in a link", () => {
  const html = auth.issued('fixture<actor>"', 'TEST_ONLY_key<&>"');
  assert.match(html, /fixture&lt;actor&gt;&quot;/);
  assert.match(html, /TEST_ONLY_key&lt;&amp;&gt;&quot;/);
  assert.doesNotMatch(html, /fixture<actor>/);
  const links = [...html.matchAll(/href="([^"]+)"/g)].map(match => match[1]);
  assert.ok(links.length >= 3);
  assert.ok(links.every(link => !link.includes("TEST_ONLY_key")));
  assert.match(html, /noindex,nofollow/);
  assert.match(html, /name="referrer" content="no-referrer"/);
  assert.match(html, /Signing in again does not restart the trial/);
});

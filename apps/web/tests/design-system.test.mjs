import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import postcss from "postcss";
import { createRequire } from "node:module";
import ts from "typescript";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const base = new URL("../", import.meta.url);
const read = path => readFileSync(new URL(path, base), "utf8");
const system = postcss.parse(read("app/(site)/design-system.css"));
function tokens(selector) {
  const result = {};
  system.walkRules(rule => {
    if (rule.selector === selector) rule.walkDecls(decl => { result[decl.prop] = decl.value; });
  });
  return result;
}
const dark = tokens(":root");
const light = { ...dark, ...tokens('html[data-theme="light"]') };
function resolve(set, token, seen = new Set()) {
  assert.ok(!seen.has(token), `circular token ${token}`);
  seen.add(token);
  const value = set[token];
  assert.ok(value, `missing ${token}`);
  const reference = value.match(/^var\((--[\w-]+)\)$/);
  return reference ? resolve(set, reference[1], seen) : value;
}
function luminance(hex) {
  assert.match(hex, /^#[\da-f]{6}$/i);
  const rgb = hex.slice(1).match(/../g).map(channel => parseInt(channel, 16) / 255)
    .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
}
function contrast(a, b) {
  const l = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l[0] + .05) / (l[1] + .05);
}

// Token checks complement (not replace) actual rendered contrast tests in e2e/.
test("Discover, the landing page and docs share the blue Rarebird palette", () => {
  assert.equal(resolve(dark, "--rb-canvas"), "#090a0d");
  assert.equal(resolve(dark, "--rb-surface"), "#15161b");
  assert.equal(resolve(dark, "--rb-action"), "#1746c9");
  assert.equal(resolve(dark, "--rb-brand"), "#83abff");
  assert.equal(resolve(light, "--rb-canvas"), "#f7f8fb");
  assert.equal(resolve(light, "--rb-action"), "#1746c9");
  assert.equal(dark["--rb-radius"], "12px");
  assert.equal(dark["--rb-radius-small"], "8px");
  assert.equal(dark["--n8n-radius-md"], "8px");
  assert.equal(dark["--n8n-radius-full"], "9999px");
});

test("text, numbers and semantic data colours have AA contrast on all standard surfaces", () => {
  for (const [name, palette] of [["dark", dark], ["light", light]]) {
    for (const surface of ["--rb-canvas", "--rb-surface", "--rb-wash", "--rb-hover"]) {
      for (const ink of ["--rb-ink", "--rb-secondary", "--rb-muted", "--rb-brand", "--rb-positive", "--rb-negative", "--rb-warning", "--rb-info"]) {
        const ratio = contrast(resolve(palette, ink), resolve(palette, surface));
        assert.ok(ratio >= 4.5, `${name} ${ink} on ${surface}: ${ratio.toFixed(2)}`);
      }
    }
    for (const surface of ["--rb-action", "--rb-action-hover"]) {
      assert.ok(contrast(resolve(palette, "--rb-action-ink"), resolve(palette, surface)) >= 7);
    }
  }
});

test("legacy component names resolve to a single semantic theme, not competing palettes", () => {
  for (const palette of [dark, light]) {
    for (const [alias, token] of Object.entries({
      "--site-green": "--rb-brand", "--site-panel": "--rb-surface", "--home-paper": "--rb-canvas",
      "--home-muted": "--rb-muted", "--home-accent": "--rb-action", "--text-primary": "--rb-ink",
      "--n8n-bg-primary": "--rb-canvas", "--n8n-text-secondary": "--rb-secondary",
    })) assert.equal(resolve(palette, alias), resolve(palette, token));
  }
});

test("local variable fonts are valid WOFF2 files with the redistributable OFL license", () => {
  const css = read("app/(site)/globals.css");
  for (const font of ["geist-latin", "geist-latin-ext", "geist-mono-latin", "geist-mono-latin-ext"]) {
    const bytes = readFileSync(new URL(`public/fonts/${font}.woff2`, base));
    assert.equal(bytes.subarray(0, 4).toString(), "wOF2");
    assert.ok(bytes.byteLength > 1000);
    assert.ok(css.includes(`/fonts/${font}.woff2`));
  }
  assert.match(read("public/fonts/OFL.txt"), /SIL OPEN FONT LICENSE/i);
  assert.match(css, /font-display:\s*swap/);
  assert.doesNotMatch(css, /fonts\.googleapis|fonts\.gstatic|Baumer/);
});

test("the root loads a small foundation with progressive, reduced-motion-safe enhancement", () => {
  const layout = read("app/(site)/layout.tsx");
  assert.match(layout, /localStorage.getItem\("rarebird-theme"\)/);
  assert.match(layout, /<UIMotion\s*\/>/);
  assert.doesNotMatch(layout, /SoftAurora|GridField|SmoothScroll|MotionEnhance|<Noise|ScrollReveal/);
  assert.doesNotMatch(layout, /import "\.\/(?:theme|refinement|rarebird-brand|motion|motion-components|public-site)\.css"/);
  const motion = read("components/site/ui-motion.tsx");
  assert.match(motion, /prefers-reduced-motion: reduce/);
  assert.match(motion, /observer\.disconnect/);
  assert.match(motion, /animation\.cancel/);
  assert.doesNotMatch(motion, /opacity:\s*0(?:[, }]|$)/);
  assert.match(read("app/(site)/globals.css"), /prefers-reduced-motion:\s*reduce/);
  // A nonzero universal duration accidentally creates transitions on plain elements.
  assert.match(read("app/(site)/globals.css"), /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*transition:\s*none\s*!important/);
});

test("the public chrome is shared and the removed promotional branding stays removed", () => {
  assert.match(read("components/site/public-page.tsx"), /<HomeNavigation/);
  const nav = read("components/site/home-navigation.tsx");
  assert.match(nav, /<ThemeToggle\s*\/>/);
  assert.doesNotMatch(nav, /GitHubIcon|rb-home-github/);
  for (const label of ["Prediction engine", "How it works", "Stocks", "Crypto", "Source code", "Jev API", "Service status"]) {
    assert.ok(!nav.includes(`label: "${label}"`), `${label} is not duplicated in public navigation`);
  }
  assert.doesNotMatch(nav, /label: "Product"/);
  assert.match(nav, /\{!insideApp && <a className="rb-home-nav-open" href="\/app">Open app/);
  // Inside the app the header must not offer to open the app again.
  assert.match(read("components/site/workspace-shell.tsx"), /<HomeNavigation[^>]*insideApp/);
  assert.match(read("components/site/mobile-navigation.tsx"), /\{!workspace && showAppLink && <a className="mobile-nav-primary"/);
  for (const file of ["components/site/site-footer.tsx", "components/site/site-footer.css", "components/site/trader-workspace.css", "components/site/trader-refresh.css"]) {
    assert.doesNotMatch(read(file), /rb-footer-banner|rb-footer-workspace-banner|FooterSignalMark|MADE FOR YOUR AGENT|rb-footer-art/);
  }
  const home = read("app/(site)/rarebird-home.css");
  assert.doesNotMatch(home, /body:has\(|--home-paper:|html\[data-theme/);
});

test("every shipped stylesheet is parseable", () => {
  function visit(directory) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const url = new URL(entry.name + (entry.isDirectory() ? "/" : ""), directory);
      if (entry.isDirectory()) visit(url);
      else if (entry.name.endsWith(".css")) assert.doesNotThrow(() => postcss.parse(readFileSync(url, "utf8")), url.pathname);
    }
  }
  visit(new URL("app/", base));
  visit(new URL("components/", base));
});

test("shared branding pairs the supplied bird with the lightweight Rarebird name", () => {
  const { outputText } = ts.transpileModule(read("components/site/brand-mark.tsx"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const module = { exports: {} };
  new Function("module", "exports", "require", outputText)(module, module.exports, createRequire(import.meta.url));
  const markup = renderToStaticMarkup(createElement(module.exports.BrandLockup));
  assert.match(markup, /<img[^>]+src="\/brand\/rarebird-logo\.svg"/);
  assert.match(markup, /brand-wordmark-img/);
  assert.match(markup, /alt="Rarebird"/);
  assert.doesNotMatch(markup, /<svg|<path/);
  for (const component of ["home-navigation", "mobile-navigation", "site-footer"]) {
    assert.match(read(`components/site/${component}.tsx`), /<BrandLockup\s*\/>/);
  }
  assert.match(read("components/site/workspace-shell.tsx"), /<HomeNavigation active=\{active\} contentId="workspace-content"/);
});

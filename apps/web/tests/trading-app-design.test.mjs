import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const source = name => readFileSync(new URL(`../components/site/${name}.tsx`, import.meta.url), "utf8");
const signals = source("signals-view");
const tree = ts.createSourceFile("signals-view.tsx", signals, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function descendants(node, predicate) {
  const found = [];
  function visit(child) { if (predicate(child)) found.push(child); ts.forEachChild(child, visit); }
  visit(node);
  return found;
}
const calls = descendants(tree, ts.isCallExpression);
const fetches = calls.filter(node => node.expression.getText(tree) === "fetch");
const pathOf = node => node.arguments[0]?.text;

test("paid prediction analysis is bounded and reachable only from its explicit button", () => {
  const paid = fetches.filter(node => pathOf(node) === "/api/markets/judge");
  assert.equal(paid.length, 1, "one paid call site, not one per market or headline");
  let owner = paid[0].parent;
  while (owner && !ts.isFunctionDeclaration(owner)) owner = owner.parent;
  assert.equal(owner?.name?.text, "analyze");
  assert.ok(owner.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.AsyncKeyword));
  assert.match(owner.getText(tree), /if\s*\(!stories\.length\s*\|\|\s*busy\s*\|\|\s*judge\)\s*return/);
  assert.match(owner.getText(tree), /method:\s*"POST"/);
  assert.match(signals, /onClick=\{analyze\}/);
  assert.match(signals, /Check market fit/);
  const automaticCalls = calls.filter(node => node.expression.getText(tree) === "useEffect");
  for (const effect of automaticCalls) assert.doesNotMatch(effect.getText(tree), /markets\/judge|\banalyze\s*\(/);
  assert.match(signals, /analyses\.get\(key\)/);
  assert.match(signals, /analyses\.set\(key,\s*body\)/);
  assert.match(signals, /analyses\.size\s*>\s*30/);
  assert.match(signals, /analyses\.delete\(analyses\.keys\(\)\.next\(\)\.value/);
});

test("prediction browsing performs just two snapshot reads with manual refresh and no polling", () => {
  const reads = fetches.filter(node => pathOf(node) !== "/api/markets/judge");
  assert.equal(reads.length, 2);
  assert.match(signals, /publicSnapshotUrl\("\/api", "\/v2\/attention\?limit=50"\)/);
  assert.doesNotMatch(signals, /\/api\/markets\/news/);
  for (const read of reads) assert.doesNotMatch(read.getText(tree), /method:\s*"POST"/);
  assert.match(signals, /\},\s*\[revision\]\)/);
  assert.match(signals, /aria-label="Refresh"/);
  assert.doesNotMatch(signals, /\bsetInterval\s*\(|\bstartVisiblePolling\s*\(/);
  assert.match(signals, /collectedPredictionEvidence\(feed/);
  assert.match(signals, /predictionCandidates\(market, evidence\)/);
  assert.match(signals, /trader-workspace\.css/);
  assert.match(signals, /className="tw-layout"/);
  assert.match(signals, /className="tw-evidence-grid"/);
});

test("the app reuses one landing navigation without duplicating the header or Open app", () => {
  const shell = source("workspace-shell");
  const nav = source("home-navigation");
  assert.doesNotMatch(shell, /\bFeatureStrip\b|<nav\b|<header className="rb-workspace-header"/);
  assert.equal((shell.match(/<HomeNavigation\b/g) ?? []).length, 1);
  assert.match(shell, /<HomeNavigation active=\{active\} contentId="workspace-content" insideApp/);
  assert.match(shell, /id="workspace-content"/);
  assert.match(nav, /!insideApp && <a className="rb-home-nav-open"/);
  assert.match(nav, /aria-label="Rarebird workspace"/);
  assert.match(nav, /WORKSPACE_LINKS\.map/);
  assert.match(nav, /aria-current=\{active === link\.href \? "page" : undefined\}/);
  assert.match(nav, /Skip to content/);
  assert.match(nav, /prefetch=\{false\}/);
  assert.match(nav, /aria-label="Rarebird home"><BrandLockup \/><\/a>/);
});

test("asset views reuse attention data and defer stored trace reads", () => {
  const terminal = source("market-terminal");
  assert.match(terminal, /<MarketSpotlightPanel \{\.\.\.screen\}/);
  assert.doesNotMatch(terminal, /<StockAttention\b/);
  const evidence = source("trader-evidence-panel");
  assert.match(evidence, /showActivity && <TypeSafeActivity/);
  assert.match(evidence, /useState\(false\)/);
});

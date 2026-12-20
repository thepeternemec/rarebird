import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";
const require = createRequire(import.meta.url);
const source = readFileSync(new URL("../lib/seo.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
const module = { exports: {} }; new Function("module","exports","require",outputText)(module,module.exports,require);
const { pageMetadata, INDEXABLE_PATHS, SITE_ORIGIN, SITE_SCHEMA, structuredDataJson } = module.exports;

test("search canonicals and social URL identities agree on the preferred HTTPS host", () => {
  for (const path of INDEXABLE_PATHS) {
    const metadata = pageMetadata(path, "Useful page | Rarebird", "A truthful description");
    const expected = new URL(path,SITE_ORIGIN).href;
    assert.equal(metadata.alternates.canonical,expected);
    assert.equal(metadata.openGraph.url,expected);
    assert.equal(metadata.openGraph.title,metadata.title);
    assert.equal(metadata.twitter.description,metadata.description);
  }
  assert.equal(new Set(INDEXABLE_PATHS).size,INDEXABLE_PATHS.length);
  for (const path of ["/app/engine","/feeds","/account","/sign-in","/api/mcp"]) assert.ok(!INDEXABLE_PATHS.includes(path));
  for (const path of ["/docs/intelligence","/legal/privacy","/app","/app/stocks","/app/crypto"]) assert.ok(INDEXABLE_PATHS.includes(path));
});
test("the public brand lists only X and Telegram as community profiles", () => {
  assert.deepEqual(SITE_SCHEMA["@graph"][0].sameAs, ["https://x.com/rarebird___", "https://t.me/rarebirdnetwork"]);
});
test("the public logo resolves and the ICO embeds the same R as the tab icons", () => {
  const asset = path => readFileSync(new URL("../public" + path, import.meta.url));
  const logo = asset(new URL(SITE_SCHEMA["@graph"][0].logo.url).pathname);
  assert.equal(logo.readUInt32BE(16), logo.readUInt32BE(20));
  assert.deepEqual(asset("/apple-touch-icon.png"), asset("/brand/r-logo-180.png"));
  const ico = asset("/favicon.ico");
  assert.equal(ico.readUInt16LE(4), 3);
  for (const [index, size] of [16, 32, 48].entries()) {
    const header = 6 + 16 * index, offset = ico.readUInt32LE(header + 12);
    assert.equal(ico[header], size);
    assert.deepEqual(ico.subarray(offset, offset + ico.readUInt32LE(header + 8)), asset(`/brand/r-logo-${size}.png`));
  }
});
test("structured data round-trips text without embedding a script terminator", () => {
  const value = { name: '</script><script>alert("source text")</script>' };
  const encoded = structuredDataJson(value);
  assert.ok(!encoded.includes("<"));
  assert.deepEqual(JSON.parse(encoded),value);
  assert.deepEqual(JSON.parse(structuredDataJson(SITE_SCHEMA)),SITE_SCHEMA);
  assert.deepEqual(SITE_SCHEMA["@graph"].map(node=>node["@type"]),["Organization","WebSite"]);
  assert.equal(SITE_SCHEMA["@graph"][1].publisher["@id"],SITE_SCHEMA["@graph"][0]["@id"]);
});

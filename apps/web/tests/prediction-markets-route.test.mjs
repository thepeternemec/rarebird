import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("../app/api/markets/route.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const component = { exports: {} };
new Function("module", "exports", "require", compiled)(component, component.exports, name => {
  assert.equal(name, "next/server");
  return { NextResponse: { json: (body, init) => ({ body, status: init?.status ?? 200 }) } };
});

test("cached bounded Gamma response retains parent event identity without per-contract lookups", async () => {
  const original = global.fetch, calls = [];
  try {
    global.fetch = async (...args) => {
      calls.push(args);
      return { ok: true, json: async () => [
        { id: "test-m1", question: "TEST ONLY Bitcoin question", slug: "specific-contract", events: [{ slug: "parent-event" }], outcomes: '["Yes","No"]', outcomePrices: '["0.6","0.4"]' },
        { id: "test-m2", question: "TEST ONLY no parent", slug: "market-only", events: [null, { slug: 123 }, { slug: "" }], outcomes: ["Yes", "No"], outcomePrices: [.2, .8] },
        { id: "test-m3", question: "TEST ONLY missing events", slug: "missing-events", outcomes: ["Yes", "No"], outcomePrices: [.5, .5] },
      ] };
    };
    const result = await component.exports.GET();
    assert.equal(result.status, 200);
    assert.equal(calls.length, 1);
    assert.match(calls[0][0], /limit=200&closed=false&order=volume24hr&ascending=false/);
    assert.equal(calls[0][1].next.revalidate, 300);
    assert.deepEqual(result.body.markets.map(row => [row.slug, row.event_slug]), [["specific-contract", "parent-event"], ["market-only", null], ["missing-events", null]]);
    assert.deepEqual(result.body.markets[0].outcomes, [{ name: "Yes", price: .6 }, { name: "No", price: .4 }]);
  } finally { global.fetch = original; }
});

test("unavailable Gamma response remains an honest error, not fabricated links", async () => {
  const original = global.fetch;
  try {
    global.fetch = async () => ({ ok: false });
    assert.deepEqual(await component.exports.GET(), { status: 502, body: { error: "polymarket_unavailable" } });
  } finally { global.fetch = original; }
});

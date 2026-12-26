import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { timingSafeEqual } from "node:crypto";
import ts from "typescript";

function load(path, stubs) {
  const source = readFileSync(new URL("../app/api/" + path + ".ts", import.meta.url), "utf8");
  const exports = {};
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function("exports", "require", code)(exports, key => {
    if (key.endsWith("deployment-mode.json")) return { default: { minuteOdds: true } };
    assert.ok(Object.hasOwn(stubs, key), key);
    return stubs[key];
  });
  return exports;
}

test("the one-minute schedule invokes only the authenticated odds handler", async () => {
  const { crons } = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url)));
  assert.deepEqual(crons, [
    { path: "/api/cron/refresh", schedule: "*/10 * * * *" },
    { path: "/api/cron/crypto-odds", schedule: "* * * * *" },
  ]);
  const prior = process.env.CRON_SECRET;
  const auth = load("cron/auth", { "node:crypto": { timingSafeEqual } });
  let calls = 0;
  const { GET } = load("cron/crypto-odds/route", {
    "../auth": auth,
    "@rarebird/api": { runMinuteOdds: async () => { calls++; return { status: "published", quotes: 3 }; } },
  });
  const invoke = secret => GET(new Request("https://example.test/api/cron/crypto-odds", {
    headers: secret ? { authorization: "Bearer " + secret } : {},
  }));
  try {
    delete process.env.CRON_SECRET;
    assert.equal((await invoke()).status, 503);
    process.env.CRON_SECRET = "unit-test-secret";
    assert.equal((await invoke()).status, 401);
    assert.equal((await invoke("unit-test-wrong!")).status, 401);
    assert.equal(calls, 0);
    const ok = await invoke(process.env.CRON_SECRET);
    assert.equal(ok.headers.get("cache-control"), "no-store");
    assert.deepEqual(await ok.json(), { status: "published", quotes: 3 });
    assert.equal(calls, 1);
  } finally {
    if (prior === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prior;
  }
});

test("visible-tab reads use only saved quotes, cap CDN age at expiry and stop on unavailable data", async () => {
  let enabled = false, reads = 0;
  const data = { generated_at: new Date().toISOString(), crypto: [{ symbol: "ETH", valid_until: new Date(Date.now() + 7000).toISOString() }] };
  const { GET } = load("markets/crypto/route", { "@rarebird/api": {
    minuteOddsEnabled: () => enabled, readMinuteOdds: async () => { reads++; return data; },
  } });
  assert.equal((await GET()).status, 503);
  assert.equal(reads, 0);
  enabled = true;
  const ok = await GET();
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), data);
  const control = ok.headers.get("cache-control");
  assert.ok(control === "no-store" || Number(control.match(/s-maxage=(\d+)/)?.[1]) <= 7);
  assert.equal(reads, 1);
  data.generated_at = new Date(Date.now() - 61_000).toISOString();
  const previous = await GET();
  assert.equal(previous.status, 200);
  assert.equal(previous.headers.get("cache-control"), "no-store");
  data.crypto[0].valid_until = new Date(Date.now() - 1).toISOString();
  const expired = await GET();
  assert.equal(expired.status, 503);
  assert.equal(expired.headers.get("cache-control"), "no-store");
});

test("live odds admit only same-site streams, never cache a tick, and detach on cancellation", async () => {
  let signal, send, enabled = false, admitted = true;
  const { GET } = load("markets/crypto/live/route", {
    "@rarebird/api": { streamEnabled: () => enabled, OddsRelay: class {
      async join(sig, emit) { signal = sig; send = emit; return admitted; }
    } },
  });
  const call = (site = "same-origin", accept = "text/event-stream", verb = "GET") =>
    GET(new Request("https://www.rarebird.network/api/markets/crypto/live",
      { headers: { "sec-fetch-site": site, accept }, method: verb }));
  assert.equal((await call()).status, 204);
  enabled = true;
  assert.equal((await call("cross-site")).status, 403);
  assert.equal((await call("same-origin", "*/*")).status, 403);
  assert.equal((await call("same-origin", "text/event-stream", "HEAD")).status, 403);
  assert.equal(signal, undefined);
  const response = await call();
  assert.match(response.headers.get("content-type"), /text\/event-stream/);
  assert.match(response.headers.get("cache-control"), /no-store/);
  const reader = response.body.getReader();
  const next = async () => new TextDecoder().decode((await reader.read()).value);
  send({ start: 1900, at: 1930, quotes: [], kalshi: false });
  assert.equal(await next(), 'data: {"start":1900,"at":1930,"quotes":[],"kalshi":false}\n\n');
  send("rotate");
  assert.match(await next(), /^event: rotate\n/);
  assert.equal((await reader.read()).done, true);
  const second = await call();
  await second.body.cancel();
  assert.equal(signal.aborted, true);
  admitted = false;
  assert.equal((await call()).status, 503);
});

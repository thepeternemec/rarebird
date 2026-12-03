import assert from "node:assert/strict";
import { test } from "node:test";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PRICE, costFor, costRequiresBody, type ResolvedKey } from "@rarebird/db";
import { createRateLimit, type RateLimitDependencies } from "./limit.js";

function fixture(overrides: Partial<RateLimitDependencies> = {}) {
  const calls = {
    counters: [] as Array<{ bucket: string; limit: number }>,
    records: [] as Array<Parameters<RateLimitDependencies["recordUsage"]>[1]>,
    charges: [] as Array<Parameters<RateLimitDependencies["spend"]>[1]>,
    keys: [] as string[], balances: [] as string[], trials: [] as string[], handlers: 0,
  };
  const sql = (() => { throw Error("Tests must never access SQL"); }) as unknown as ReturnType<RateLimitDependencies["db"]>;
  const dependencies: RateLimitDependencies = {
    // All storage boundaries are replaced. Pricing is intentionally canonical.
    costFor,
    costRequiresBody,
    hasDatabaseEnv: () => true,
    db: () => sql,
    hashKey: async value => `hashed:${value}`,
    consumeRateLimit: async (_sql, bucket, limit) => {
      calls.counters.push({ bucket, limit });
      return { allowed: true, limit, remaining: limit - 1, resetSeconds: 42 };
    },
    resolveKey: async (_sql, secret) => { calls.keys.push(secret); return null; },
    recordUsage: async (_sql, row) => { calls.records.push(row); },
    openBalance: async (_sql, account) => { calls.balances.push(account); return { availableMicro: 100000, creditsMicro: 100000, toppedUpMicro: 0 }; },
    trialFor: async (_sql, account) => { calls.trials.push(account); return { startedAt: null, expiresAt: null, expired: false }; },
    spend: async (_sql, row) => {
      calls.charges.push(row);
      return { balance: { availableMicro: 100000 - row.costMicro, creditsMicro: 100000 - row.costMicro, toppedUpMicro: 0 }, charged: row.costMicro };
    },
    ...overrides,
  };
  const app = new Hono();
  app.use("*", createRateLimit(dependencies));
  const read = (body: unknown = { ok: true }) => app.get("*", c => { calls.handlers++; return c.json(body); });
  return { app, calls, dependencies, read };
}
const keyed = (accountId: string | null): Partial<RateLimitDependencies> => ({
  resolveKey: async () => ({ keyHash: "key_hash", label: "test", accountId } satisfies ResolvedKey),
});
const auth = { authorization: "Bearer secret", "x-forwarded-for": "203.0.113.5" };

test("anonymous free reads retain one address counter but no usage ledger or response clone", async t => {
  const clone = t.mock.method(Response.prototype, "clone");
  for (const endpoint of ["attention", "stock-screener", "events", "asset-engine/feed", "catalysts", "stock-quotes", "markets", "topics"]) {
    const f = fixture(); f.read({ partial: true, score: null, large: "x".repeat(100000) });
    const response = await f.app.request(`/api/v2/${endpoint}`, { headers: { "x-forwarded-for": "203.0.113.5, 10.0.0.1" } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("x-rarebird-cost-micro"), "0");
    assert.equal(response.headers.get("x-ratelimit-tier"), "anonymous");
    assert.equal(f.calls.counters.length, 1);
    assert.equal(f.calls.counters[0]!.bucket, "ip:hashed:203.0.113.5");
    assert.equal(Number(response.headers.get("x-ratelimit-limit")), f.calls.counters[0]!.limit);
    assert.equal(f.calls.records.length, 0); assert.equal(f.calls.charges.length, 0);
    assert.equal((await response.json() as { score: null }).score, null);
  }
  assert.equal(clone.mock.callCount(), 0);
});

test("anonymous response-priced reads keep ledger and exact empty/moved/watch prices", async t => {
  const clone = t.mock.method(Response.prototype, "clone");
  for (const [path, body, cost] of [
    ["news", { items: [] }, PRICE.checkEmpty],
    ["news", { items: [{}] }, PRICE.checkMoved],
    ["changes", { items: [] }, PRICE.checkEmpty],
    ["changes", { items: [{}] }, PRICE.checkMoved],
    ["watch", { results: [{ moved: true }, { moved: false }] }, PRICE.checkMoved + PRICE.checkEmpty],
  ] as const) {
    const f = fixture(); f.read(body);
    const response = await f.app.request(`/api/v2/${path}?beat_id=b_06c91290de1c`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("x-rarebird-cost-micro"), String(cost));
    assert.equal(f.calls.counters.length, 1); assert.equal(f.calls.records.length, 1);
    assert.deepEqual(f.calls.records[0], { accountId: null, keyHash: null, route: `/api/v2/${path}`, beatId: "b_06c91290de1c", costMicro: cost, creditsAfter: null });
    assert.deepEqual(await response.json(), body);
  }
  assert.equal(clone.mock.callCount(), 5);
});

test("constant-priced brief writes usage without cloning JSON", async t => {
  const clone = t.mock.method(Response.prototype, "clone");
  const f = fixture(); f.read({ items: [{ title: "Attributed report" }] });
  const response = await f.app.request("/api/v2/brief");
  assert.equal(response.headers.get("x-rarebird-cost-micro"), String(PRICE.brief));
  assert.equal(f.calls.records[0]!.costMicro, PRICE.brief);
  assert.equal(f.calls.counters.length, 1); assert.equal(clone.mock.callCount(), 0);
});

test("hand-issued keyed zero-cost reads retain ledger and keyed limiter", async () => {
  const f = fixture(keyed(null)); f.read();
  const response = await f.app.request("/api/v2/attention", { headers: auth });
  assert.equal(response.headers.get("x-ratelimit-tier"), "keyed");
  assert.equal(f.calls.counters.length, 1); assert.equal(f.calls.counters[0]!.bucket, "key:key_hash");
  assert.equal(f.calls.records.length, 1); assert.equal(f.calls.records[0]!.keyHash, "key_hash");
  assert.equal(f.calls.records[0]!.costMicro, 0); assert.equal(f.calls.charges.length, 0);
  assert.equal(f.calls.balances.length, 0); assert.equal(f.calls.trials.length, 0);
});

test("account keys preserve balance/trial checks, free ledger and paid charging", async () => {
  for (const paid of [false, true]) {
    const f = fixture(keyed("account")); f.read({ items: [{}] });
    const response = await f.app.request(paid ? "/api/v2/news" : "/api/v2/attention", { headers: auth });
    assert.equal(response.status, 200);
    assert.deepEqual(f.calls.balances, ["account"]); assert.deepEqual(f.calls.trials, ["account"]);
    assert.equal(f.calls.counters.length, 1);
    if (paid) {
      assert.equal(f.calls.records.length, 0); assert.equal(f.calls.charges.length, 1);
      assert.equal(f.calls.charges[0]!.accountId, "account"); assert.equal(f.calls.charges[0]!.costMicro, PRICE.checkMoved);
      assert.equal(response.headers.get("x-rarebird-charged-micro"), String(PRICE.checkMoved));
      assert.equal(response.headers.get("x-rarebird-credits-micro"), String(100000 - PRICE.checkMoved));
    } else {
      assert.equal(f.calls.records.length, 1); assert.equal(f.calls.records[0]!.keyHash, "key_hash");
      assert.equal(f.calls.records[0]!.costMicro, 0); assert.equal(f.calls.charges.length, 0);
      assert.equal(f.calls.records[0]!.accountId, null, "preserve existing zero-cost keyed ledger shape");
    }
  }
});

test("expired/exhausted account refusal remains before handler, including free keyed reads", async () => {
  for (const expired of [false, true]) {
    const f = fixture({ ...keyed("account"),
      openBalance: async () => ({ availableMicro: expired ? 100000 : 0, creditsMicro: expired ? 100000 : 0, toppedUpMicro: 0 }),
      trialFor: async () => ({ startedAt: new Date("2026-01-01"), expiresAt: new Date("2026-01-08"), expired }),
    }); f.read();
    const response = await f.app.request("/api/v2/attention", { headers: auth });
    assert.equal(response.status, 402);
    assert.equal((await response.json() as { error: { code: string } }).error.code, expired ? "trial_expired" : "payment_required");
    assert.equal(f.calls.counters.length, 1); assert.equal(f.calls.handlers, 0);
    assert.equal(f.calls.records.length, 0); assert.equal(f.calls.charges.length, 0);
    const trial = await f.app.request("/api/keys/trial", { headers: auth });
    assert.equal(trial.status, 200, "trial inspection exception unchanged");
    assert.equal(f.calls.records.length, 1, "keyed free inspection still recorded");
  }
});

test("expired trial may still spend topped-up funds", async () => {
  const f = fixture({ ...keyed("account"),
    openBalance: async () => ({ availableMicro: 110000, creditsMicro: 100000, toppedUpMicro: 10000 }),
    trialFor: async () => ({ startedAt: new Date("2026-01-01"), expiresAt: new Date("2026-01-08"), expired: true }),
  }); f.read({ items: [] });
  const response = await f.app.request("/api/v2/news", { headers: auth });
  assert.equal(response.status, 200); assert.equal(f.calls.charges.length, 1);
});

test("429 remains a bounded refusal before route work, ledger, balance and billing parsing", async t => {
  const clone = t.mock.method(Response.prototype, "clone");
  let count = 0;
  const f = fixture({ ...keyed("account"), consumeRateLimit: async (_sql, _bucket, limit) => { count++; return { allowed: false, limit, remaining: 0, resetSeconds: 42 }; } });
  f.read({ large: "x".repeat(1000000) });
  const response = await f.app.request("/api/v2/news", { headers: auth });
  assert.equal(response.status, 429); assert.equal(response.headers.get("retry-after"), "42");
  assert.equal(response.headers.get("x-ratelimit-remaining"), "0"); assert.equal(count, 1);
  assert.equal(f.calls.handlers, 0); assert.equal(f.calls.balances.length, 0);
  assert.equal(f.calls.records.length, 0); assert.equal(f.calls.charges.length, 0);
  assert.equal(clone.mock.callCount(), 0); assert.ok((await response.text()).length < 1000);
});

test("body-size caps still refuse requests after exactly one limiter upsert", async () => {
  const f = fixture();
  f.app.post("/api/v2/asset-engine", bodyLimit({ maxSize: 32 }), c => { f.calls.handlers++; return c.json({ ok: true }); });
  const response = await f.app.request("/api/v2/asset-engine", { method: "POST", headers: { "content-length": "128", "content-type": "application/json" }, body: "x".repeat(128) });
  assert.equal(response.status, 413); assert.equal(f.calls.counters.length, 1);
  assert.equal(f.calls.handlers, 0); assert.equal(f.calls.records.length, 0);
});

test("counter failure stays fail-open; account trial storage failure stays fail-closed", async t => {
  const counter = fixture({ consumeRateLimit: async () => { throw Error("counter unavailable"); } }); counter.read();
  assert.equal((await counter.app.request("/api/v2/attention")).status, 200);
  assert.equal(counter.calls.handlers, 1); assert.equal(counter.calls.records.length, 0);
  t.mock.method(console, "error", () => {});
  const account = fixture({ ...keyed("account"), trialFor: async () => { throw Error("trial unavailable"); } }); account.read();
  const response = await account.app.request("/api/v2/attention", { headers: auth });
  assert.equal(response.status, 503); assert.equal(account.calls.handlers, 0);
  assert.equal((await response.json() as { error: { code: string } }).error.code, "trial_unavailable");
});

test("unknown bearer remains anonymous; preflight, health and missing DB exemptions unchanged", async () => {
  const unknown = fixture(); unknown.read();
  assert.equal((await unknown.app.request("/api/v2/attention", { headers: auth })).status, 200);
  assert.deepEqual(unknown.calls.keys, ["secret"]); assert.equal(unknown.calls.records.length, 0);
  assert.equal(unknown.calls.counters[0]!.bucket, "ip:hashed:203.0.113.5");
  const exempt = fixture(); exempt.app.all("*", c => c.json({ ok: true }));
  assert.equal((await exempt.app.request("/api/health")).status, 200);
  assert.equal((await exempt.app.request("/api/v2/attention", { method: "OPTIONS" })).status, 200);
  assert.equal(exempt.calls.counters.length, 0);
  for (const overrides of [{ hasDatabaseEnv: () => false }, { db: () => { throw Error("no connection"); } }]) {
    const noDb = fixture(overrides); noDb.read();
    assert.equal((await noDb.app.request("/api/v2/attention")).status, 200);
    assert.equal(noDb.calls.counters.length, 0); assert.equal(noDb.calls.records.length, 0);
  }
});

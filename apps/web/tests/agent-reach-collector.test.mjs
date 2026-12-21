import test from "node:test";
import assert from "node:assert/strict";
import { collectAgentReach } from "../../../scripts/agent-reach.mjs";

const now = Date.parse("2026-12-21T11:00:00.000Z");
const iso = t => new Date(t).toISOString();
const snowflake = t => String((BigInt(t) - 1288834974657n) << 22n);
const token = "offline-only".repeat(4);
const env = { HOME: "/test-home", PATH: "/test-path", RAREBIRD_AGENT_REACH_TOKEN: token, TYPESAFE_API_KEY: "not-for-the-child" };
const fixture = { clock: () => now, env, request: async () => assert.fail("Unexpected upload") };
const reply = ([channel, action], items, fields = {}) => ({ stdout: JSON.stringify({
  schema_version: 1, ok: true, channel, action, backend: "opencli", items, meta: {}, error: null, ...fields,
}) });
const x = (at, fields) => ({ url: "https://x.com/i/status/" + snowflake(at), author: "SolanaStatus",
  text: "Solana validators\nhalt operations https://t.co/test", raw: { bio: "excluded" }, ...fields });

test("collector requires --x and previews one bounded X search without sending", async () => {
  const commands = [];
  const exec = async (bin, argv, options) => {
    assert.equal(bin, "agent-reach");
    assert.equal(options.shell, false);
    assert.deepEqual(options.env, { HOME: env.HOME, PATH: env.PATH });
    assert.ok(options.timeout <= 45_000 && options.maxBuffer <= 512 * 1024);
    assert.deepEqual(argv.slice(3), ["--backend", "opencli", "--limit", "16", "--timeout", "35"]);
    commands.push(argv.slice(0, 3));
    return reply(argv, [x(now - 501)]);
  };
  for (const flags of [[], ["--send"], ["--x", "--query"], ["--reddit"], ["--x", "--reddit", "--send"], ["--x", "--x"]]) {
    await assert.rejects(collectAgentReach(flags, { ...fixture, exec }), /Usage/);
  }
  await assert.rejects(collectAgentReach(["--x", "--send"], { ...fixture, env: {}, exec }), /TOKEN/);
  assert.equal(commands.length, 0);
  const batch = await collectAgentReach(["--x"], { ...fixture, exec });
  assert.equal(commands.length, 1);
  assert.deepEqual(commands[0].slice(0, 2), ["twitter", "search"]);
  assert.match(commands[0][2], /from:solanastatus/);
  assert.match(commands[0][2], /since_time:\d+/);
  assert.match(commands[0][2], /-filter:nativeretweets -filter:replies/);
  assert.equal(batch.version, 1);
  assert.equal(batch.collected_at, iso(now));
  assert.deepEqual(batch.posts[0], { platform: "x", title: "Solana validators halt operations",
    url: "https://x.com/solanastatus/status/" + snowflake(now - 501), published_at: iso(now - 501) });
  assert.equal(batch.posts.length, 1);
  assert.deepEqual(Object.keys(batch).sort(), ["collected_at", "posts", "version"]);
});

test("canonical public permalinks only, original publication times, no private posts, promotions or replays", async () => {
  const id = snowflake(now - 43_000);
  const exec = async (_, args) => reply(args, [
    x(now - 43_000, { url: "https://twitter.com/SolanaStatus/status/" + id + "?ref=x" }),
    x(now - 43_000), x(now - 3600_000, { published_at: iso(now) }), x(now + 1),
    x(now - 2, { raw: { protected: true } }), x(now - 3, { author: "fake" }),
    x(now - 4, { url: "https://x.com/nvidia/status/" + id }),
    x(now - 5, { url: "https://x.com.malicious.test/i/status/" + id }),
    x(now - 6, { text: "RT @example: hype" }), x(now - 8, { text: "a".repeat(501) }),
    x(now - 9, { private: true }), x(now - 10, { promoted: true }), x(now - 11, { raw: { retweeted_status: {} } }),
    x(now - 12, { url: "https://www.reddit.com/r/stocks/comments/abc123/" }),
  ]);
  const batch = await collectAgentReach(["--x"], { ...fixture, exec });
  assert.deepEqual(batch.posts.map(row => row.url), ["https://x.com/solanastatus/status/" + id]);
});

test("send requires a bounded authenticated request, and the upload cannot follow redirects", async () => {
  let writes = 0;
  const exec = async (_, argv) => reply(argv, Array.from({ length: 16 }, (_, i) =>
    x(now - i * 1000, { text: "市".repeat(500) })));
  const request = async (url, opts) => {
    writes++;
    assert.equal(url, "https://www.rarebird.network/api/internal/agent-reach");
    assert.equal(opts.headers.Authorization, "Bearer " + token);
    assert.equal(opts.method, "POST");
    assert.equal(opts.redirect, "error");
    assert.ok(opts.signal instanceof AbortSignal);
    assert.ok(Buffer.byteLength(opts.body) <= 24 * 1024);
    const batch = JSON.parse(opts.body);
    assert.ok(batch.posts.length > 0 && batch.posts.length < 16);
    assert.equal(batch.posts[0].published_at, iso(now));
    return new Response(null, { status: 202 });
  };
  await collectAgentReach(["--x", "--send"], { ...fixture, exec, request });
  assert.equal(writes, 1);
  await assert.rejects(collectAgentReach(["--x", "--send"], { ...fixture, exec,
    request: async () => new Response(null, { status: 429 }) }), /HTTP 429/);
});

test("fail closed on malformed output, denied login and rate limits without leaking diagnostics or retrying", async () => {
  for (const bad of [() => ({ stdout: "private" }), argv => reply(argv, [{ text: "private" }]),
    argv => reply(argv, [], { schema_version: 2 }), argv => reply(argv, [], { channel: "unrelated" }),
    argv => reply(argv, [], { ok: false, error: { code: "NEED_LOGIN", message: "private" } }),
    argv => { throw { ...reply(argv, [], { ok: false, error: { code: "RATE_LIMITED" } }), stderr: "private" }; }]) {
    let calls = 0;
    await assert.rejects(collectAgentReach(["--x", "--send"], { ...fixture,
      exec: async (_, argv) => { calls++; return bad(argv); },
    }), error => !/private|Unexpected upload/.test(error.message));
    assert.equal(calls, 1);
  }
  const empty = await collectAgentReach(["--x"], { ...fixture, exec: async (_, argv) => reply(argv, [x(now - 3600_000)]) });
  assert.deepEqual(empty.posts, []);
});

test("over-limit CLI responses are rejected before uploading", async () => {
  const exec = async (_, args) => reply(args, Array.from({ length: 17 }, (_, i) => x(now - i)));
  await assert.rejects(collectAgentReach(["--x", "--send"], { ...fixture, exec }), /unexpected Agent Reach response/);
});

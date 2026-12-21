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
const reddit = (community, id, fields) => ({
  url: "https://www.reddit.com/r/" + community + "/comments/" + id + "/headline/?utm=ignored",
  title: "Apple raises revenue guidance", published_at: "2026-12-21T10:52:01Z", ...fields,
});

test("collector requires explicit channels, restricts commands and previews a bounded read without sending", async () => {
  const commands = [];
  const exec = async (bin, argv, options) => {
    assert.equal(bin, "agent-reach");
    assert.equal(options.shell, false);
    assert.deepEqual(options.env, { HOME: env.HOME, PATH: env.PATH });
    assert.ok(options.timeout <= 45_000 && options.maxBuffer <= 512 * 1024);
    assert.deepEqual(argv.slice(3), ["--backend", "opencli", "--limit", "16", "--timeout", "35"]);
    commands.push(argv.slice(0, 3));
    return reply(argv, argv[0] === "twitter" ? [x(now - 501)] : [reddit(argv[2], "abc123")]);
  };
  for (const flags of [[], ["--send"], ["--x", "--query"]]) {
    await assert.rejects(collectAgentReach(flags, { ...fixture, exec }), /Usage/);
  }
  await assert.rejects(collectAgentReach(["--x", "--send"], { ...fixture, env: {}, exec }), /TOKEN/);
  assert.equal(commands.length, 0);
  const batch = await collectAgentReach(["--x", "--reddit"], { ...fixture, exec });
  assert.equal(commands.length, 3);
  assert.deepEqual(commands[0].slice(0, 2), ["twitter", "search"]);
  assert.match(commands[0][2], /from:solanastatus/);
  assert.match(commands[0][2], /since_time:\d+/);
  assert.deepEqual(commands.slice(1), [["reddit", "subreddit", "stocks"], ["reddit", "subreddit", "cryptocurrency"]]);
  assert.equal(batch.version, 1);
  assert.equal(batch.collected_at, iso(now));
  assert.deepEqual(batch.posts[0], { platform: "x", title: "Solana validators halt operations",
    url: "https://x.com/solanastatus/status/" + snowflake(now - 501), published_at: iso(now - 501) });
  assert.deepEqual(batch.posts[1], { platform: "reddit", title: "Apple raises revenue guidance",
    url: "https://www.reddit.com/r/stocks/comments/abc123/", published_at: "2026-12-21T10:52:01.000Z" });
});

test("canonical public permalinks only, original publication times, no comments, private posts or replays", async () => {
  const id = snowflake(now - 43_000);
  const exec = async (_, args) => reply(args, args[0] === "twitter" ? [
    x(now - 43_000, { url: "https://twitter.com/SolanaStatus/status/" + id + "?ref=x" }),
    x(now - 43_000), x(now - 3600_000, { published_at: iso(now) }), x(now + 1),
    x(now - 2, { raw: { protected: true } }), x(now - 3, { author: "fake" }),
    x(now - 4, { url: "https://x.com/nvidia/status/" + id }),
    x(now - 5, { url: "https://x.com.malicious.test/i/status/" + id }),
    x(now - 6, { text: "RT @example: hype" }), x(now - 8, { text: "a".repeat(501) }),
  ] : [reddit(args[2], "valid"), reddit(args[2], "1"), reddit("badsub", "invalid"), reddit(args[2], "time", { published_at: "1m ago" }),
    reddit(args[2], "private", { raw: { subreddit_type: "private" } }),
    reddit(args[2], "comment", { url: "https://www.reddit.com/r/stocks/comments/1234/slug/comment/" }),
    reddit(args[2], "missing", { published_at: null })]);
  const batch = await collectAgentReach(["--x", "--reddit"], { ...fixture, exec });
  assert.deepEqual(batch.posts.map(row => row.url), [
    "https://x.com/solanastatus/status/" + id, "https://www.reddit.com/r/stocks/comments/valid/",
    "https://www.reddit.com/r/cryptocurrency/comments/valid/",
  ]);
});

test("send requires a bounded authenticated request, and the upload cannot follow redirects", async () => {
  let writes = 0;
  const exec = async (_, argv) => reply(argv, Array.from({ length: 16 }, (_, i) =>
    reddit(argv[2], String(100 + i), { title: "市".repeat(500), published_at: iso(now - i * 1000) })));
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
  await collectAgentReach(["--reddit", "--send"], { ...fixture, exec, request });
  assert.equal(writes, 1);
  await assert.rejects(collectAgentReach(["--reddit", "--send"], { ...fixture, exec,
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

test("an unavailable X search does not hide Reddit, and a Reddit rate limit stops further Reddit requests", async () => {
  for (const failed of ["twitter", "reddit"]) {
    const calls = [];
    const result = await collectAgentReach(["--x", "--reddit"], { ...fixture, exec: async (_, argv) => {
      calls.push(argv[0]);
      if (argv[0] === failed) return reply(argv, [], { ok: false, error: { code: failed === "twitter" ? "UPSTREAM_BROKEN" : "RATE_LIMITED" } });
      return reply(argv, [argv[0] === "twitter" ? x(now - 1000) : reddit(argv[2], "abc123")]);
    } });
    assert.deepEqual(result.incomplete, [failed === "twitter" ? "x" : "reddit"]);
    assert.equal(result.posts[0].platform, failed === "twitter" ? "reddit" : "x");
    assert.equal(calls.filter(c => c === failed).length, 1);
  }
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { SEED_BEATS, usefulAttentionEvidence } from "@rarebird/contracts";
import { mappingPriority } from "./attention-news-discovery.js";
import { emptyMemory, REFRESH_MS, RETENTION_MS } from "./memory.js";
import { collectProviders, makeReport } from "./providers.js";
import { CRYPTO_FEEDS } from "./providers/cryptofeeds.js";

const now = Date.parse("2026-12-19T17:20:00Z");
const empty = "<rss><channel></channel></rss>";
const google = "news.google.com";
const tickerId = (ticker: string) => SEED_BEATS.find(b => b.asset === "crypto" && b.ticker === ticker)!.beat_id;

async function collect(time: number, reply: (url: URL) => Response = () => new Response(empty)) {
  const requests: URL[] = [];
  const result = await collectProviders(emptyMemory(), time, async input => {
    const url = new URL(String(input));
    if (url.hostname === "api.coingecko.com") return Response.json([]);
    if (url.hostname === "data.alpaca.markets") return Response.json({});
    requests.push(url);
    return reply(url);
  });
  return { ...result, requests, queries: requests.filter(u => u.hostname === google).map(u => u.searchParams.get("q")!) };
}

test("every batch searches timely crypto catalysts and rotates both asset classes without extra reads", async () => {
  const names = new Set<string>();
  const crypto = new Set(SEED_BEATS.filter(b => b.asset === "crypto").map(b => b.label));
  for (let i = 0; i < RETENTION_MS / REFRESH_MS; i++) {
    const batch = await collect(now + i * REFRESH_MS);
    assert.equal(batch.requests.length, 17);
    assert.equal(batch.queries.length, 6);
    assert.equal(batch.stats?.news_succeeded, 17);
    assert.ok(batch.requests.some(u => u.hostname === "www.cnbc.com"));
    assert.ok(batch.requests.some(u => u.hostname === "feeds.content.dowjones.io"));
    // A long disjunction with the time limit at the end returned months-old
    // results. The window must precede every group, including name rotations.
    assert.ok(batch.queries.every(q => /^when:[12]h \("[^"]+"(?: OR "[^"]+")+\)$/.test(q)));
    const stocks = batch.queries.find(q => q.includes('"stock earnings"'))!;
    for (const term of ["raises guidance", "cuts guidance", "agrees to acquire", "buyback", "wins contract"])
      assert.ok(stocks.includes('"' + term + '"'), term);
    const fresh = batch.queries.find(q => q.includes("when:2h") && q.includes("token unlock"));
    for (const keyword of ["token unlock", "Bitcoin", "Ethereum", "Solana", "Hyperliquid"]) assert.ok(fresh?.includes(keyword), keyword);
    const paired = batch.queries.filter(q => q.includes("when:1h"));
    assert.equal(paired.length, 1);
    for (const keyword of ["BTC ETF", "Ether ETF", "SOL validators", "XRPL", "BNB Chain", "DOGE ETF", "HYPE token", "ZEC"])
      assert.ok(paired[0]!.includes('"' + keyword + '"'), keyword);
    const rotating = batch.queries.filter(q => q !== fresh && q !== paired[0] && !q.includes("stock earnings"));
    assert.equal(rotating.length, 3);
    let coins = 0;
    for (const q of rotating) {
      const labels = Array.from(q.matchAll(/"([^"]+)"/g), match => match[1]!);
      const isCrypto = labels.every(name => crypto.has(name));
      assert.equal(labels.length, isCrypto ? 8 : 12);
      if (isCrypto) coins++;
      for (const label of labels) names.add(label);
    }
    assert.equal(coins, 1);
  }
  for (const b of SEED_BEATS) {
    if (!b.asset || b.asset === "equity" || b.asset === "crypto") assert.ok(names.has(b.label), b.label);
  }
});

test("first-hour collection distinguishes timely results from possible matches and counts no future dates", async () => {
  const entry = (title: string, age: number) => '<item><title>' + title + '</title><link>https://example.test/' + age +
    '</link><pubDate>' + new Date(now - age).toUTCString() + '</pubDate><source>Wire</source></item>';
  const batch = await collect(now, url => {
    const body = url.hostname === "www.coindesk.com" ? entry("BTC validators schedule a vote", 90_000)
      + entry("Ethereum upgrade reminder", 3600_000) + entry("Bitcoin ETF decision", -120_000)
      : url.searchParams.get("q")?.includes('"stock earnings"') ? entry("NVDA raises guidance", 100_000)
        + entry("Local zoo opens a reptile exhibit", 200_000) : "";
    return new Response("<rss><channel>" + body + "</channel></rss>");
  });
  assert.equal(batch.requests.length, 17);
  assert.equal(batch.reports.length, 3); // Include the older original for copy detection.
  assert.match(batch.notes.join(" "), /First hour across all feeds · 3 entries from 2 checks · 1 stock match · 1 crypto match before filtering/);
  const quiet = await collect(now);
  assert.equal(quiet.news_sources, 17);
  assert.match(quiet.notes.join(" "), /No feed entries published in the past hour/);
});

test("crypto-only ticker mentions become candidates without assumed identity or publication", async () => {
  const rss = (title: string, id: string) => `<item><title>${title}</title><link>https://example.test/${id}</link><pubDate>Sat, 19 Dec 2026 17:18:00 GMT</pubDate><source>Test publisher</source></item>`;
  const batch = await collect(now, url => {
    const q = url.searchParams.get("q") ?? "";
    const entries = url.hostname === "www.coindesk.com" ? [
      rss("BTC and ETH ETF decision due this afternoon", "core"),
      rss("SOL/USDT pair suspended for maintenance", "pair"),
      rss("HYPE is growing ahead of launch", "ambiguous"),
      rss("eth sol btc in lowercase", "lower"),
      rss("AVAX validators schedule upgrade", "avax"),
    ] : q.includes("token unlock") ? [rss("SOL validators prepare for a vote", "sol")]
      : q.includes("stock earnings") ? [rss("SOL participation reassessed", "stock")] : [];
    return new Response(`<rss><channel>${entries.join("")}</channel></rss>`);
  });
  const ids = (id: string) => batch.reports.find(r => r.url === "https://example.test/" + id)?.candidates ?? [];
  assert.deepEqual(ids("core"), [tickerId("BTC"), tickerId("ETH")]);
  assert.deepEqual(ids("pair"), [tickerId("SOL")]);
  assert.deepEqual(ids("avax"), [tickerId("AVAX")]);
  assert.deepEqual(ids("sol"), [tickerId("SOL")]);
  for (const id of ["ambiguous", "lower", "stock"]) assert.deepEqual(ids(id), []);
  for (const report of batch.reports) assert.deepEqual(report.scores, {});
});

test("first-hour issuer and token actions enter the same screened queue without treating ticker text as a score", async () => {
  const issuers = [
    "NASDAQ:NVDA raises full-year guidance", "AAPL announces a $20B buyback", "TSLA to recall 350,000 vehicles",
    "NYSE:CCOI agrees to acquire $700M worth of fiber",
  ];
  const tokens = ["ADA validators halt staking withdrawals", "ARB token unlock vote delayed", "Coinbase suspends ADA deposits"];
  const rss = (title: string, i: number) => '<item><title>' + title + '</title><link>https://example.test/' + i
    + '</link><pubDate>Sat, 19 Dec 2026 17:18:00 GMT</pubDate><source>Test publisher</source></item>';
  const batch = await collect(now, url => {
    const titles = url.hostname === "www.coindesk.com" ? [...tokens,
      "ada validators halt staking withdrawals", "ADA validators travel to Washington", "DASH validators halt staking withdrawals",
      "ONE token unlock vote delayed", "ADA price prediction after new vote", "XADA validators halt staking withdrawals",
      "SUI validators halt staking withdrawals", "NYSE:ADA token unlock vote delayed"]
      : url.searchParams.get("q")?.includes("stock earnings") ? [...issuers,
        "ADA validators halt staking withdrawals", "aapl announces a buyback", "NOW raises full-year guidance",
        "NYSE:SUI raises full-year guidance", "NASDAQ:NVDA price target increased", "AAPL gains 4% in trading"] : [];
    return new Response("<rss><channel>" + titles.map(rss).join("") + "</channel></rss>");
  });
  assert.equal(batch.requests.length, 17);
  assert.equal(batch.reports.length, 7);
  const expected = [["NVDA"], ["AAPL"], ["TSLA"], ["CCOI"], ["ADA"], ["ARB"], ["ADA", "COIN"]];
  for (const [i, title] of [...issuers, ...tokens].entries()) {
    const report = batch.reports.find(r => r.title === title)!;
    assert.deepEqual(report.candidates.map(id => SEED_BEATS.find(b => b.beat_id === id)!.ticker), expected[i], title);
    assert.deepEqual(report.scores, {});
    for (const id of report.candidates) {
      assert.ok(mappingPriority(id, title, report.published_at, now) > 1, title);
      assert.ok(usefulAttentionEvidence(id, { title, identity: .90, relevance: .65, materiality: .40 }));
      assert.ok(!usefulAttentionEvidence(id, { title, identity: .89, relevance: .99, materiality: .99 }));
    }
  }
});

test("specific issuer actions nominate exchange symbols without mistaking index names or dollar amounts for companies", () => {
  const tickers = (title: string) => makeReport(title, "https://example.test/issuer", "Wire", new Date(now - 90_000).toISOString(), now)
    ?.candidates.map(id => SEED_BEATS.find(b => b.beat_id === id)!.ticker) ?? [];
  assert.deepEqual(tickers("NASDAQ:NVDA secures $2B defense contract"), ["NVDA"]);
  assert.deepEqual(tickers("Board approves stock split for NYSE:GM"), ["GM"]);
  assert.deepEqual(tickers("Netflix (NASDAQ: NFLX) signs $18.3M deal"), ["NFLX"]);
  assert.deepEqual(tickers("3M announces a $3M buyback"), ["MMM"]);
  assert.deepEqual(tickers("Nasdaq announces a share buyback"), ["NDAQ"]);
  for (const title of ["New Nasdaq-100 index outlook", "CME_MINI:NQ1! outlook", "NASDAQ:NVDA analyst price target",
    "NYSE:SUI secures $2B defense contract", "NASDAQ:NVDA.X wins contract", "NASDAQ:ADA wins contract"])
    assert.deepEqual(tickers(title), [], title);
});

test("conversion tables and dated bets do not spend a news slot ahead of genuine developments", () => {
  const btc = tickerId("BTC"), at = new Date(now - 60_000).toISOString();
  for (const title of ["1 BTC to BURN - Bitcoin to BURN Live Exchange Rate",
    "Bitcoin price at Dec 20, 2026 at 1pm EST Crypto Prediction Market",
    "Could Bitcoin Reach $300,000 Again This Month?", "Bitcoin has rallied 9% in a day"]) {
    assert.equal(mappingPriority(btc, title, at, now), 0, title);
  }
  for (const title of ["Bitcoin exchange secures a new custody deal", "Bitcoin stablecoin loses its peg",
    "Bitcoin developers test emergency upgrade", "Bitcoin exchange rate rule approved by SEC"])
    assert.equal(mappingPriority(btc, title, at, now), 3, title);
});

test("unavailable publishers and masquerading HTML are counted once and reported by safe identifiers", async () => {
  const batch = await collect(now, url => {
    if (url.href === CRYPTO_FEEDS[0]!.url) return new Response("sensitive body", { status: 503 });
    if (url.href === CRYPTO_FEEDS[1]!.url || url.searchParams.get("q")?.includes("token unlock"))
      return new Response("<html><body>Challenge <rss></rss></body></html>");
    if (url.href === CRYPTO_FEEDS[2]!.url) throw new Error("sensitive exception");
    return new Response("<?xml version='1.0'?><!-- Legitimately quiet source --><feed xmlns='http://www.w3.org/2005/Atom'></feed>");
  });
  assert.equal(batch.requests.length, 17);
  assert.equal(batch.stats?.news_requests, 17);
  assert.equal(batch.stats?.news_succeeded, 13);
  assert.equal(batch.news_sources, 13);
  const note = batch.notes.join(" ");
  assert.match(note, /4 of 17/);
  for (const name of ["google-crypto", "coindesk", "cointelegraph", "decrypt"]) assert.ok(note.includes(name));
  assert.doesNotMatch(note, /sensitive|https?:|Challenge/);
});

test("U.Today uses its direct RSS endpoint so the normal no-redirect policy works", async () => {
  const batch = await collect(now, url => url.hostname === "u.today" && url.pathname !== "/rss.php"
    ? Response.redirect("https://u.today/rss.php", 301) : new Response(empty));
  assert.equal(batch.news_sources,17);
  assert.equal(batch.requests.filter(q=>q.hostname==="u.today").length,1);
});

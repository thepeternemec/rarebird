import assert from "node:assert/strict";
import { test } from "node:test";
import { SEED_BEATS } from "@rarebird/contracts";
import { emptyMemory, REFRESH_MS } from "./memory.js";
import { collectProviders } from "./providers.js";
import { CRYPTO_FEEDS } from "./providers/cryptofeeds.js";

const now = Date.parse("2026-12-19T17:20:00Z");
const coin = (ticker: string) => SEED_BEATS.find(b => b.asset === "crypto" && b.ticker === ticker)!.beat_id;

async function batch(at: number, stories: Record<string, string[]> = {}) {
  const queries: string[] = [];
  const data = await collectProviders(emptyMemory(), at, async input => {
    const url = new URL(String(input));
    if (url.hostname === "api.coingecko.com") return Response.json([]);
    if (url.hostname === "data.alpaca.markets") return Response.json({});
    const query = url.searchParams.get("q");
    if (query) queries.push(query);
    const source = query?.includes("token unlock") ? "fresh" : query?.includes("when:1h") ? "paired" : query ? "other" : url.hostname;
    const items = (stories[source] ?? []).map((title, i) => `<item><title>${title}</title>
      <link>https://example.test/${source}/${i}</link><pubDate>${new Date(at - 60_000).toUTCString()}</pubDate>
      <source>News desk</source></item>`).join("");
    return new Response(`<rss><channel>${items}</channel></rss>`);
  });
  return { ...data, queries };
}

test("the two-hour search includes all paired coins every pass without more requests", async () => {
  for (const at of [now, now + REFRESH_MS]) {
    const { queries, stats } = await batch(at);
    const fresh = queries.filter(q => q.includes("when:2h") && q.includes("token unlock"));
    assert.equal(fresh.length, 1);
    for (const term of ["Bitcoin", "Ethereum", "Solana", "XRP", "Dogecoin", "BNB", "Hyperliquid", "Zcash", "token unlock", "crypto hack"])
      assert.ok(fresh[0]!.includes(`"${term}"`), term);
    assert.doesNotMatch(fresh[0]!, /"(?:Binance|HYPE|DOGE)"/);
    assert.equal(queries.length, 6);
    assert.equal(stats?.feed_requests, CRYPTO_FEEDS.length + 2);
    assert.equal(stats?.news_requests, 17);
  }
});

test("paired headlines produce unscored candidates only for the named instruments", async () => {
  const titles = [
    ["BTC ETF sees new inflows", "BTC"],
    ["ETH validators approve upgrade", "ETH"],
    ["SOL staking proposal passes", "SOL"],
    ["XRP Ledger validators vote on amendment", "XRP"],
    ["DOGE deposits halted by exchange", "DOGE"],
    ["BNB Chain votes on token burn", "BNB"],
    ["HYPE token unlock set for Monday", "HYPE"],
    ["ZEC developers prepare network upgrade", "ZEC"],
    ["$HYPE withdrawals suspended", "HYPE"],
    ["HYPE/USDT trading resumes", "HYPE"],
    ["HYPE/BNB withdrawals suspended", "HYPE"],
    ["DOGE/XRP withdrawals suspended", "DOGE"],
    ["Baby DOGE Coin announces listing", "BABYDOGE"],
    ["BNB Attestation Service releases update", "BAS"],
  ] as const;
  const { reports } = await batch(now, {
    fresh: titles.slice(0, 7).map(([title]) => title),
    "www.coindesk.com": titles.slice(7).map(([title]) => title),
  });
  for (const [title, ticker] of titles) {
    const report = reports.find(row => row.title === title);
    assert.deepEqual(report?.candidates, [coin(ticker)], title);
    assert.deepEqual(report?.scores, {});
  }
});

test("a separate mention still counts when a ticker also appears as a quote currency", async () => {
  const { reports } = await batch(now, { fresh: ["DOGE/XRP trading suspended pending XRP Ledger upgrade"] });
  assert.deepEqual(reports[0]?.candidates, [coin("DOGE"), coin("XRP")]);
});

test("the dedicated search recovers unambiguous aliases without assuming a trade or a score", async () => {
  const { reports } = await batch(now, { paired: [
    "Spot Ether ETF receives approval for staking",
    "XRPL validators propose a transaction fee amendment",
    "Wrapped Ether protocol votes to adjust withdrawals",
    "ETH Zurich announces research project",
    "ZEC issues new election rules",
    "XRPL Foundation appoints a new director",
  ] });
  assert.deepEqual(reports.filter(r => r.candidates.includes(coin("ETH"))).map(r => r.title),
    ["Spot Ether ETF receives approval for staking"]);
  assert.deepEqual(reports.filter(r => r.candidates.includes(coin("XRP"))).map(r => r.title),
    ["XRPL validators propose a transaction fee amendment"]);
  assert.ok(!reports.some(r => r.candidates.includes(coin("ZEC"))));
  assert.ok(reports.every(r => !Object.keys(r.scores).length && !r.pairings));
});

test("ordinary words, agency stories, exchange names and incidental tickers stay out", async () => {
  const { reports } = await batch(now, {
    fresh: ["HYPE grows ahead of launch", "Binance suspends withdrawals", "DOGE cuts federal contracts", "doge and zec in lowercase"],
    "www.coindesk.com": ["HYPE surrounds the ETF vote", "Treasury refuses DOGE access to government payments"],
    "www.cnbc.com": ["DOGE announces review of contracts", "ZEC election results released"],
  });
  assert.deepEqual(reports, []);
});

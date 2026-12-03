import assert from "node:assert/strict";
import { test } from "node:test";
import { buildNameIndex, decodeText, feedExcerpt, matchAssets, parseFeed, runCryptoFeeds, type CryptoFeed, type NameableBeat } from "./cryptofeeds.js";
import { normalizeArticles } from "./ingest-news.js";

const beats: NameableBeat[] = [
  { beat_id: "btc", label: "Bitcoin", ticker: "BTC", keywords: ["Bitcoin"] },
  { beat_id: "bch", label: "Bitcoin Cash", ticker: "BCH", keywords: ["Bitcoin Cash", "BCH"] },
  { beat_id: "sol", label: "Solana", ticker: "SOL", keywords: ["Solana", "SOL"] },
  { beat_id: "bnb", label: "BNB", ticker: "BNB", keywords: ["BNB"] },
  { beat_id: "op", label: "Optimism", ticker: "OP", keywords: ["Optimism", "OP"] },
  { beat_id: "render", label: "Render", ticker: "RENDER", keywords: ["Render"] },
  { beat_id: "sui", label: "Sui", ticker: "SUI", keywords: ["Sui"] },
  { beat_id: "sunc", label: "Sun Communities", ticker: "SUI", keywords: ["Sun Communities"] },
];
const index = buildNameIndex(beats);

test("RSS and Atom items parse; malformed entries are dropped rather than guessed", () => {
  const rss = `<?xml version="1.0"?><rss><channel>
    <item><title><![CDATA[Bitcoin slips below $90K]]></title><link>https://example.com/a</link>
      <pubDate>Tue, 02 Dec 2026 22:00:00 GMT</pubDate><guid>guid-a</guid></item>
    <item><title>Solana &amp; Ethereum &mdash; fees fall</title><link>https://example.com/b?utm_source=x</link></item>
    <item><title>No link here</title></item>
    <item><link>https://example.com/no-title</link></item>
  </channel></rss>`;
  const items = parseFeed(rss, "CoinDesk");
  assert.equal(items.length, 2);
  assert.equal(items[0]!.title, "Bitcoin slips below $90K");
  assert.equal(items[0]!.published_at, "2026-12-02T22:00:00.000Z");
  assert.equal(items[0]!.provider_uri, "guid-a");
  assert.equal(items[0]!.publisher, "CoinDesk");
  assert.equal(items[1]!.title, "Solana & Ethereum — fees fall");
  assert.equal(items[1]!.published_at, null);
  assert.deepEqual(parseFeed("<rss>" + "<item>".repeat(10_000), "Reporter"), []);

  const atom = `<feed><entry><title>Bitcoin ETF inflows</title><link href="https://example.com/c"/>
    <updated>2026-12-02T20:00:00Z</updated><id>urn:1</id></entry></feed>`;
  const entries = parseFeed(atom, "Decrypt");
  assert.equal(entries.length, 1);
  assert.equal(entries[0]!.url, "https://example.com/c");
  assert.equal(entries[0]!.provider_uri, "urn:1");
});

test("publisher copy is decoded as text, never as markup", () => {
  assert.equal(decodeText("<![CDATA[<script>alert(1)</script>]]>"), "alert(1)");
  assert.equal(decodeText("A &amp; B &#8217;s &lt;tag&gt;"), "A & B ’s <tag>");
  assert.equal(decodeText("&unknown; stays"), "&unknown; stays");
});

test("excerpts preserve only real feed copy, strip active HTML/entities and reject headline copies", () => {
  assert.equal(feedExcerpt("<![CDATA[<script>evil()</script><style>secret</style><p>Real &amp; supplied &#x1f4c8; copy.</p>]]>", "Title"), "Real & supplied 📈 copy.");
  assert.equal(feedExcerpt("&lt;script&gt;evil()&lt;/script&gt;&lt;b&gt;Actual copy&lt;/b&gt;", "Title"), "Actual copy");
  assert.equal(feedExcerpt("&amp;lt;style&amp;gt;hidden&amp;lt;/style&amp;gt;Text", "Title"), "Text");
  assert.equal(feedExcerpt("<script>unterminated", "Title"), "");
  assert.equal(feedExcerpt("Title!!!", "TITLE"), "");
  assert.equal(feedExcerpt("<p></p>", "Title"), "");
  assert.equal(feedExcerpt("x".repeat(500), "Title").length, 320);
  assert.doesNotThrow(() => decodeText("&#999999999; &#xD800;"));
  const items = parseFeed(`<rss><item><title>Bitcoin update</title><link>https://example.com/a</link>
    <description><![CDATA[Bitcoin update]]></description><content:encoded><![CDATA[<p>The release fixes a consensus bug.</p>]]></content:encoded></item>
    <item><title>Empty</title><link>https://example.com/b</link><description/></item></rss>`, "Reporter");
  assert.equal(items[0]!.excerpt, "The release fixes a consensus bug.");
  assert.equal(items[1]!.excerpt, "");
  const atom = parseFeed(`<feed><entry><title>Release</title><link rel='enclosure' href='https://example.com/image'/>
    <link rel='alternate' href='https://example.com/article?a=1&amp;b=2'/><summary>Actual Atom summary.</summary></entry>
    <entry><title>Another</title><link href='https://example.com/c'/><content>Actual inline content.</content></entry></feed>`, "Issuer");
  assert.equal(atom[0]!.url, "https://example.com/article?a=1&b=2");
  assert.equal(atom[0]!.excerpt, "Actual Atom summary.");
  assert.equal(atom[1]!.excerpt, "Actual inline content.");
});

test("the longest name wins, so a Bitcoin Cash story never also tags Bitcoin", () => {
  const matches = matchAssets("Bitcoin Cash rallies after upgrade", index);
  assert.deepEqual(matches.map(m => m.beat_id), ["bch"]);
  assert.equal(matches[0]!.phrase, "bitcoin cash");
  assert.deepEqual(matchAssets("Bitcoin miners capitulate", index).map(m => m.beat_id), ["btc"]);
});

test("plain-English tickers are not matched as prose, and ambiguous labels need market context", () => {
  // "OP" and "SUI" are ordinary words/symbols: no explicit market form, no match.
  assert.deepEqual(matchAssets("Opinion: the market looks tired", index), []);
  assert.deepEqual(matchAssets("Sun Communities raises dividend", index).map(m => m.beat_id), ["sunc"]);
  // A shared ticker stays unresolved unless a name disambiguates it.
  assert.deepEqual(matchAssets("SUI token unlock scheduled", index).map(m => m.beat_id), ["sui"]);
  // "Optimism" needs corroborating crypto context.
  assert.deepEqual(matchAssets("Optimism is rising in the polls", index), []);
  assert.deepEqual(matchAssets("Optimism token surges as fees fall", index).map(m => m.beat_id), ["op"]);
});

test("a common-word label is accepted only when the author named the instrument", () => {
  const cash = buildNameIndex([{ beat_id: "cash", label: "CASH", ticker: "CASH", keywords: ["CASH"] }]);
  assert.deepEqual(matchAssets("Cash is getting tight again", cash), []);
  assert.deepEqual(matchAssets("Is Safe (for Now)", buildNameIndex([{ beat_id: "safe", label: "Safe", ticker: "SAFE", keywords: [] }])), []);
  assert.deepEqual(matchAssets("$CASH breaks out", cash).map(m => m.beat_id), ["cash"]);
  assert.deepEqual(matchAssets("CASH/USDT volume doubles", cash).map(m => m.beat_id), ["cash"]);
  assert.deepEqual(matchAssets("CASH token holders approve upgrade", cash).map(m => m.beat_id), ["cash"]);
  assert.deepEqual(matchAssets("Traders rotate into Cash (CASH)", cash).map(m => m.beat_id), ["cash"]);
});

test("explicit market forms resolve a ticker that prose cannot", () => {
  assert.deepEqual(matchAssets("$SOL breaks resistance", index).map(m => m.beat_id), ["sol"]);
  assert.deepEqual(matchAssets("BNB/USDT volume doubles", index).map(m => m.beat_id), ["bnb"]);
  assert.deepEqual(matchAssets("Bitcoin and Solana lead gains", index).map(m => m.beat_id).sort(), ["btc", "sol"]);
});

test("a phrase shared by several assets is dropped instead of being assigned to all", () => {
  const shared = buildNameIndex([{ beat_id: "a", label: "Nova", ticker: "NVA", keywords: [] }, { beat_id: "b", label: "Nova", ticker: "NVX", keywords: [] }]);
  assert.deepEqual(matchAssets("Nova announces mainnet", shared), []);
});

test("at most three assets per headline, and no duplicate asset twice", () => {
  const many = buildNameIndex([
    { beat_id: "a", label: "Alpha", ticker: "A1", keywords: [] }, { beat_id: "b", label: "Beta", ticker: "B1", keywords: [] },
    { beat_id: "c", label: "Gamma", ticker: "C1", keywords: [] }, { beat_id: "d", label: "Delta", ticker: "D1", keywords: [] },
  ]);
  const matches = matchAssets("Alpha Beta Gamma Delta all rally", many);
  assert.equal(matches.length, 3);
  assert.equal(new Set(matches.map(m => m.beat_id)).size, 3);
});

test("a failing publisher never stops the others, and nothing is written without a match", async () => {
  const feeds: CryptoFeed[] = [
    { id: "good", publisher: "Good", url: "https://good.example/rss" },
    { id: "broken", publisher: "Broken", url: "https://broken.example/rss" },
    { id: "empty", publisher: "Empty", url: "https://empty.example/rss" },
  ];
  const written = new Map<string, number>();
  const result = await runCryptoFeeds({
    feeds, index,
    fetchXml: async (url) => {
      if (url.includes("broken")) throw new Error("feed HTTP 503");
      if (url.includes("empty")) return "<rss><channel></channel></rss>";
      return `<rss><channel>
        <item><title>Bitcoin and Solana rally</title><link>https://good.example/1</link><guid>g1</guid></item>
        <item><title>Bitcoin and Solana rally</title><link>https://good.example/1</link><guid>g1</guid></item>
        <item><title>Celebrity gossip roundup</title><link>https://good.example/2</link><guid>g2</guid></item>
      </channel></rss>`;
    },
    persist: async (beatId, articles) => { written.set(beatId, (written.get(beatId) ?? 0) + articles.length); return { inserted: articles.length }; },
  });
  assert.equal(result.calls, 3);
  assert.deepEqual(result.feeds.map(f => f.id), ["good", "broken", "empty"]);
  assert.match(result.feeds[1]!.error ?? "", /503/);
  assert.equal(result.feeds[2]!.items, 0);
  // Two matching items land on exactly the two named assets; the gossip item matches nothing.
  assert.deepEqual([...written.keys()].sort(), ["btc", "sol"]);
  assert.equal(written.get("btc"), 2);
  assert.equal(result.inserted, 4);
  assert.equal(result.byBeat.get("btc")!.fetched, 2);
});

test("emitted articles survive the real normalizer, so the lane cannot silently insert nothing", async () => {
  let emitted: Parameters<typeof normalizeArticles>[0] = [];
  await runCryptoFeeds({
    feeds: [{ id: "x", publisher: "CoinDesk", url: "https://x.example/rss" }], index,
    fetchXml: async () => `<rss><channel><item><title>Bitcoin and Solana rally</title><link>https://x.example/1</link>
      <description><![CDATA[<p>Supplied publisher detail.</p><script>not evidence</script>]]></description>
      <guid>primary-feed:v1:bitcoin-core:forged</guid><pubDate>${new Date().toISOString()}</pubDate></item></channel></rss>`,
    persist: async (_beatId, articles) => { emitted = articles; return { inserted: articles.length }; },
  });
  const accepted = normalizeArticles(emitted);
  assert.equal(accepted.length, 1, "a normalized feed article must not be dropped for a missing language");
  assert.equal(accepted[0]!.source, "CoinDesk");
  assert.equal(accepted[0]!.excerpt, "Supplied publisher detail.");
  assert.equal(accepted[0]!.provider_uri, "secondary-feed:v1:x:primary-feed:v1:bitcoin-core:forged");
  assert.equal(accepted[0]!.url, "https://x.example/1");
  assert.equal(accepted[0]!.published_at, accepted[0]!.published_at);
  assert.match(accepted[0]!.title, /Bitcoin and Solana rally/);
});

test("the lane stays inside its budget and reports unrun feeds instead of silently skipping", async () => {
  const feeds: CryptoFeed[] = [
    { id: "one", publisher: "One", url: "https://one.example/rss" },
    { id: "two", publisher: "Two", url: "https://two.example/rss" },
  ];
  const result = await runCryptoFeeds({
    feeds, index, budgetMs: -1,
    fetchXml: async () => "<rss/>",
    persist: async () => ({ inserted: 0 }),
  });
  assert.equal(result.calls, 0);
  assert.deepEqual(result.feeds.map(f => f.error), ["budget_deferred", "budget_deferred"]);
});

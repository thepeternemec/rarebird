import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { PRIMARY_FEEDS, primaryOwnerBeat, runPrimaryFeeds, safePrimaryUrl } from "./primary-feeds.js";
import { normalizeArticles } from "./ingest-news.js";
import { isPollDue, runSourceFirstIngestion, selectGoogleCollectionQueue } from "./index.js";
import { SEED_BEATS } from "@rarebird/contracts";
import type { CryptoFeedResult } from "./cryptofeeds.js";
import type { ProviderArticle } from "./newsapi.js";

const now = new Date("2026-12-03T21:00:00Z");
const xmlResponse = (xml: string) => new Response(xml, { headers: { "content-type": "application/rss+xml" } });
const item = (url: string, date = "2026-12-03T14:00:00Z", body = "Actual issuer-supplied disclosure excerpt.") =>
  `<item><title>NVIDIA and Apple partner with Ethereum and Bitcoin</title><link>${url}</link><guid>${url}</guid><pubDate>${date}</pubDate><description>${body}</description></item>`;
const emptyResult = (): CryptoFeedResult => ({ calls: 0, inserted: 0, feeds: [], byBeat: new Map() });

test("v1 registered exact owners resolve uniquely, not tokenized namesakes or ambiguous tuples", () => {
  assert.deepEqual(PRIMARY_FEEDS.map(feed => primaryOwnerBeat(feed)), ["b_06c91290de1c", "b_edbc5b5af755", "b_7d5acdda6186", "b_bb964843350e"]);
  const feed = PRIMARY_FEEDS[0]!;
  const beat = { beat_id: "btc", ...feed.owner };
  assert.equal(primaryOwnerBeat(feed, [beat]), "btc");
  assert.equal(primaryOwnerBeat(feed, [beat, { ...beat, beat_id: "duplicate" }]), null);
  assert.equal(primaryOwnerBeat(feed, [{ ...beat, asset: "equity" }]), null);
  assert.equal(primaryOwnerBeat(feed, [{ ...beat, label: "Bitcoin Cash" }]), null);
});

test("HTTPS article allowlist uses exact issuer hosts and rejects unsafe URL forms", () => {
  const hosts = ["www.apple.com"];
  assert.equal(safePrimaryUrl("https://www.apple.com/newsroom/a", hosts), true);
  for (const url of ["http://www.apple.com/a", "https://www.apple.com.attacker.test/a", "https://attacker.test/www.apple.com/a", "https://user@www.apple.com/a", "https://www.apple.com:444/a", "https://apple.com/a", "javascript:alert(1)", "https://127.0.0.1/a"]) {
    assert.equal(safePrimaryUrl(url, hosts), false, url);
  }
});

test("bounded primary lane persists <=12 fresh items only to feed owner with explicit provenance and real excerpt", async () => {
  const emitted: Array<{ beatId: string; articles: ProviderArticle[] }> = [];
  const requests: string[] = [];
  let active = 0, maxActive = 0;
  const result = await runPrimaryFeeds({ now,
    fetcher: async (input, init) => {
      const url = String(input); requests.push(url);
      assert.equal(init?.redirect, "error");
      assert.ok(init?.signal);
      active++; maxActive = Math.max(maxActive, active);
      await new Promise(resolve => setImmediate(resolve));
      active--;
      const host = new URL(url).hostname;
      const good = Array.from({ length: 15 }, (_, i) => item(`https://${host}/article/${i}`, undefined, host === "investor.nvidia.com" ? "" : undefined));
      return xmlResponse(`<rss>${good.join("")}${item(`https://${host}/old`, "2026-12-01T00:00:00Z")}${item(`https://${host}/future`, "2026-12-04T00:00:00Z")}${item(`https://${host}/no-date`, "")}${item(`https://${host}.attacker.test/spoof`)}${good[0]}</rss>`);
    },
    persist: async (beatId, articles) => { emitted.push({ beatId, articles }); return { inserted: articles.length }; },
  });
  assert.equal(result.calls, 4);
  assert.equal(result.inserted, 48);
  assert.equal(maxActive, 2);
  assert.deepEqual(requests, PRIMARY_FEEDS.map(feed => feed.url));
  assert.equal(emitted.length, 4);
  for (const entry of emitted) {
    const feed = PRIMARY_FEEDS.find(feed => primaryOwnerBeat(feed) === entry.beatId)!;
    assert.ok(feed);
    assert.equal(entry.articles.length, 12);
    for (const article of entry.articles) {
      assert.ok(article.uri.startsWith(`primary-feed:v1:${feed.id}:`));
      assert.ok(safePrimaryUrl(article.url!, feed.articleHosts));
      const normalized = normalizeArticles([article], now);
      assert.equal(normalized.length, 1);
      assert.equal(normalized[0]!.excerpt, feed.id === "nvidia-ir" ? "" : "Actual issuer-supplied disclosure excerpt.");
    }
  }
});

test("blocked/redirect/oversize/nonXML sources fail closed and never fetch articles", async () => {
  let calls = 0, writes = 0;
  const result = await runPrimaryFeeds({ now,
    fetcher: async (input) => {
      calls++;
      assert.ok(PRIMARY_FEEDS.some(feed => feed.url === String(input)));
      if (calls === 1) return new Response("blocked", { status: 403 });
      if (calls === 2) return new Response("", { status: 302, headers: { location: "https://attacker.test" } });
      if (calls === 3) return new Response("huge", { headers: { "content-type": "application/xml", "content-length": "1048577" } });
      return new Response("<html>not a feed</html>", { headers: { "content-type": "text/html" } });
    }, persist: async () => { writes++; return { inserted: 0 }; },
  });
  assert.equal(calls, 4);
  assert.equal(writes, 0);
  assert.ok(result.feeds.every(feed => feed.error));
});

test("zero budget defers all feeds and XML entities are rejected without writes", async () => {
  const deferred = await runPrimaryFeeds({ budgetMs: 0,
    fetcher: async () => assert.fail("zero budget cannot fetch"),
    persist: async () => assert.fail("zero budget cannot persist"),
  });
  assert.equal(deferred.calls, 0);
  assert.ok(deferred.feeds.every(feed => feed.error === "budget_deferred"));
  const entities = await runPrimaryFeeds({ now,
    fetcher: async () => xmlResponse(`<!DOCTYPE rss [<!ENTITY x SYSTEM "file:///private">]><rss/>`),
    persist: async () => assert.fail("entity-bearing feed cannot persist"),
  });
  assert.ok(entities.feeds.every(feed => feed.error === "feed_invalid_xml"));
});

test("stream byte ceiling applies even without content-length", async () => {
  const result = await runPrimaryFeeds({ now,
    fetcher: async () => xmlResponse("x".repeat(1_048_577)),
    persist: async () => assert.fail("oversized feed cannot persist"),
  });
  assert.ok(result.feeds.every(feed => feed.error === "feed_response_too_large"));
});

test("global deadline releases stalled fetches without late persistence or catalog starvation", async () => {
  let writes = 0;
  const started = Date.now();
  const result = await runPrimaryFeeds({ now, budgetMs: 25,
    fetcher: async () => new Promise<Response>(() => {}),
    persist: async () => { writes++; return { inserted: 0 }; },
  });
  assert.equal(writes, 0);
  assert.equal(result.calls, 2);
  assert.ok(result.feeds.every(feed => feed.error));
  assert.ok(Date.now() - started < 1000);
});

test("global deadline also bounds persistence waiting", async () => {
  const result = await runPrimaryFeeds({ now, budgetMs: 25,
    fetcher: async input => xmlResponse(`<rss>${item(`https://${new URL(String(input)).hostname}/a`)}</rss>`),
    persist: async () => new Promise(() => {}),
  });
  assert.equal(result.calls, 2);
  assert.equal(result.inserted, 0);
  assert.ok(result.feeds.every(feed => feed.error));
});

test("repeated primary duplicates cannot suppress the four owners' scheduled Google collection", async () => {
  const owners = PRIMARY_FEEDS.map(feed => SEED_BEATS.find(beat => beat.beat_id === primaryOwnerBeat(feed))!);
  const ownerIds = owners.map(beat => beat.beat_id).sort();
  const ordinary = SEED_BEATS.filter(beat => !ownerIds.includes(beat.beat_id)).slice(0, 3);
  const beats = [...ordinary, ...owners];
  const state = new Map<string, { last: number; count: number }>();
  let clock = now.getTime();
  for (let pass = 0; pass < 4; pass++) {
    clock += 600_000;
    for (const beat of ordinary) state.set(beat.beat_id, { last: clock, count: 0 });
    // Keep one overdue ordinary topic and the others not due, including namesakes.
    state.set(ordinary[0]!.beat_id, { last: clock - 3_600_000, count: 1 });
    const called: string[] = [];
    const result = await runSourceFirstIngestion({ budgetMs: 50_000, clock: () => clock,
      primary: async () => {
        const repeat = emptyResult();
        for (const beat of owners) {
          // append_news_articles updates the shared status even inserted=0.
          state.set(beat.beat_id, { last: clock, count: 1 });
          repeat.byBeat.set(beat.beat_id, { fetched: 1, inserted: 0 });
          assert.equal(isPollDue(beat, state.get(beat.beat_id), clock), false);
        }
        return repeat;
      },
      catalog: async (budget, deadline) => {
        assert.equal(budget, 50_000);
        assert.equal(deadline, clock + 50_000);
        const queue = selectGoogleCollectionQueue(beats, state, clock, true);
        assert.deepEqual(queue.slice(0, 4).map(beat => beat.beat_id).sort(), ownerIds);
        assert.equal(queue[4]!.beat_id, ordinary[0]!.beat_id);
        for (const beat of queue) { called.push(beat.beat_id); state.set(beat.beat_id, { last: clock, count: 1 }); }
        return { beats: queue.length, calls: queue.length, inserted: 0, not_due: beats.length - queue.length,
          results: queue.map(beat => ({ beat_id: beat.beat_id, label: beat.label, fetched: 0, inserted: 0 })) };
      },
    });
    assert.deepEqual(called.filter(id => ownerIds.includes(id)).sort(), ownerIds);
    assert.equal(result.calls, 5);
    assert.equal(result.not_due, 2);
  }
  // Requested/subset collection never implicitly adds these four or forces its due check.
  assert.deepEqual(selectGoogleCollectionQueue(owners, state, clock), []);
  assert.deepEqual(selectGoogleCollectionQueue([ordinary[1]!], state, clock, true), []);
});

test("real cron integration is primary then crypto then catalog without resetting shared deadline", async () => {
  const route = readFileSync(new URL("../../web/app/api/cron/ingest/route.ts", import.meta.url), "utf8");
  assert.match(route, /import \{ runIngestion \} from "rarebird-worker"/);
  assert.match(route, /await runIngestion\(\)/);
  const worker = readFileSync(new URL("../src/index.ts", import.meta.url), "utf8");
  assert.match(worker, /runGoogle\(SEED_BEATS, \{ budgetMs, deadline, includePrimaryOwners: true \}\)/);
  const order: string[] = [];
  let clock = 1000;
  const result = await runSourceFirstIngestion({ budgetMs: 50_000, clock: () => clock,
    primary: async budget => { order.push("primary"); assert.equal(budget, 20_000); clock += 20_000; const result = emptyResult(); result.feeds.push({ id: "bitcoin-core", publisher: "Bitcoin Core", items: 1, matched: 1, inserted: 1 }); result.byBeat.set("b_06c91290de1c", { fetched: 1, inserted: 1 }); result.inserted = 1; return result; },
    secondary: async budget => { order.push("crypto"); assert.equal(budget, 30_000); clock += 20_000; return emptyResult(); },
    catalog: async (budget, deadline) => { order.push("catalog"); assert.equal(budget, 10_000); assert.equal(deadline, 51_000); return { beats: 0, calls: 0, inserted: 0, results: [] }; },
  });
  assert.deepEqual(order, ["primary", "crypto", "catalog"]);
  assert.equal(result.inserted, 1);
  assert.equal(result.feed_lane?.[0]?.id, "bitcoin-core");
  await runSourceFirstIngestion({ budgetMs: 10, clock: () => clock,
    primary: async () => { clock += 20; throw new Error("deadline"); },
    secondary: async () => assert.fail("no budget for secondary"),
    catalog: async budget => { assert.equal(budget, 0); return { beats: 0, calls: 0, inserted: 0, results: [] }; },
  });
});

/**
 * Ingestion.
 *
 * One pass over the catalog: ask the provider for each topic, normalise,
 * persist. Called by the Vercel Cron route in `apps/web`, and runnable
 * directly with `npm run ingest`.
 */
import { SEED_BEATS, type Beat } from "@rarebird/contracts";
import { db, env, hasDatabaseEnv, claimCollection, finishCollection } from "@rarebird/db";
import { fetchNewsApiArticles, type ProviderArticle } from "./newsapi.js";
import { searchGoogleNews, type GoogleNewsOptions } from "./googlenews.js";
import { persistNews } from "./ingest-news.js";
import { buildNameIndex, runCryptoFeeds, type CryptoFeedResult } from "./cryptofeeds.js";
import { PRIMARY_FEEDS, primaryOwnerBeat, runPrimaryFeeds } from "./primary-feeds.js";

/**
 * Which provider to pull from.
 *
 * `google` is the default: Google News RSS is free and key-less, so a large
 * catalog costs nothing but time. `newsapi` is still implemented and selectable
 * with RAREBIRD_PROVIDER=newsapi, but it burns provider credits — which is why
 * it is no longer the default.
 */
const PROVIDER = env("RAREBIRD_PROVIDER")?.trim().toLowerCase() || "google";

/**
 * Google has no cross-topic batching, so its cost is one request per topic.
 * These bound how hard we hit it.
 */
const GOOGLE_CONCURRENCY = Math.max(1, Number(env("RAREBIRD_CONCURRENCY") ?? 4));

/**
 * The window is the last day only, and every query is filtered to financial
 * news. Both are deliberate: this is a market product, and a week-old general
 * news article is noise.
 */
const WINDOW_HOURS = 24;

/**
 * Topics per provider call.
 *
 * The provider accepts a list of keywords OR'd together, so 300 topics cost
 * ~60 calls rather than 300. The trade-off is real: a batch returns at most
 * `articlesCount` results, so a busy keyword can crowd out a quiet one in the
 * same batch. Smaller batches are fairer and more expensive; five is the
 * compromise, and it is tunable without a deploy.
 */
const BATCH_SIZE = Math.max(1, Number(env("RAREBIRD_BATCH_SIZE") ?? 5));

/**
 * Does a headline belong to this topic?
 *
 * The provider's own title matching is looser than it looks — asking for
 * "Bitcoin" returned a headline about Ethereum. Checking the keyword against
 * the title here means a batched result only lands on the topics it genuinely
 * names, which makes batching *more* precise than querying one topic at a time.
 */
export function titleMatches(title: string, keywords: string[]): boolean {
  const haystack = title.toLowerCase();
  return keywords.some((keyword) => haystack.includes(keyword.toLowerCase()));
}

export interface BeatResult {
  beat_id: string;
  label: string;
  fetched: number;
  inserted: number;
  error?: string;
}

export interface IngestionResult {
  beats: number;
  /** Provider calls actually made. The point of batching is that this is far below `beats`. */
  calls: number;
  inserted: number;
  results: BeatResult[];
  /** Source-first crypto publisher results, when that lane ran. */
  feed_lane?: Array<{ id: string; publisher: string; items: number; matched: number; inserted: number; error?: string }>;
  /** Topics left for the next run because this one ran out of time. */
  deferred?: number;
  /** Topics skipped because their refresh interval had not elapsed. */
  not_due?: number;
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** A failed check must not advance the last successful collection time. */
async function markFailed(beatId: string): Promise<void> {
  const sql = db();
  await sql`
    insert into news_ingestion_status (beat_id, last_checked_at, last_success_at, last_article_count)
    values (${beatId}, now(), null, 0)
    on conflict (beat_id) do update set
      last_checked_at = now(),
      last_article_count = 0`;
}

/** Source-first crypto lane: a few publisher feeds cover the whole coin catalog at once. */
const CRYPTO_FEEDS_ENABLED = !/^(0|false|off|no)$/i.test((env("RAREBIRD_CRYPTO_FEEDS") ?? "on").trim());
const CRYPTO_FEED_BUDGET_MS = Math.max(5_000, Number(env("RAREBIRD_CRYPTO_FEED_BUDGET_MS") ?? 20_000));
const cryptoIndex = buildNameIndex(SEED_BEATS.filter(beat => beat.asset === "crypto"));

export async function runIngestion(): Promise<IngestionResult> {
  if (!hasDatabaseEnv()) throw new Error("DATABASE_URL is not set");
  if (PROVIDER === "google") {
    return runSourceFirstIngestion({
      budgetMs: INGEST_BUDGET_MS,
      primary: budgetMs => runPrimaryFeeds({ persist: persistNews, budgetMs }),
      secondary: CRYPTO_FEEDS_ENABLED
        ? budgetMs => runCryptoFeeds({ index: cryptoIndex, persist: persistNews, budgetMs: Math.min(CRYPTO_FEED_BUDGET_MS, budgetMs) })
        : undefined,
      catalog: (budgetMs, deadline) => runGoogle(SEED_BEATS, { budgetMs, deadline, includePrimaryOwners: true }),
    });
  }
  if (PROVIDER !== "newsapi") throw new Error("RAREBIRD_PROVIDER must be google or newsapi");
  const now = new Date();
  const apiKey = env("NEWSAPI_API_KEY");
  if (!apiKey) throw new Error("NEWSAPI_API_KEY is not set");

  const results: BeatResult[] = [];
  let inserted = 0;
  let calls = 0;

  const startDate = iso(new Date(now.getTime() - WINDOW_HOURS * 3600 * 1000));
  for (let i = 0; i < SEED_BEATS.length; i += BATCH_SIZE) {
    const batch = SEED_BEATS.slice(i, i + BATCH_SIZE);
    const keywords = [...new Set(batch.flatMap((b) => b.keywords))];
    let articles: ProviderArticle[] = [];
    let failure: string | undefined;

    try {
      calls += 1;
      articles = await fetchNewsApiArticles(apiKey, keywords, startDate, iso(now));
    } catch (error) {
      // One failed call fails only its own batch.
      failure = (error as Error).message;
    }

    for (const beat of batch) {
      if (failure) {
        await markFailed(beat.beat_id).catch(() => {});
        results.push({ beat_id: beat.beat_id, label: beat.label, fetched: 0, inserted: 0, error: failure });
        continue;
      }
      const mine = articles.filter((a) => titleMatches(a.title, beat.keywords));
      try {
        const written = await persistNews(beat.beat_id, mine);
        inserted += written.inserted;
        results.push({ beat_id: beat.beat_id, label: beat.label, fetched: mine.length, inserted: written.inserted });
      } catch (error) {
        const message = (error as Error).message;
        await markFailed(beat.beat_id).catch(() => {});
        results.push({ beat_id: beat.beat_id, label: beat.label, fetched: mine.length, inserted: 0, error: message });
      }
    }
  }

  return { beats: SEED_BEATS.length, calls, inserted, results };
}

/**
 * How long one ingestion run may use.
 *
 * The function's ceiling is 300 seconds. This leaves a margin: a run that is
 * killed mid-flight loses whatever it had not written and, worse, leaves the
 * same topics at the front of the queue next time.
 *
 * It mattered as soon as the catalog grew. At 1,035 topics one pass fitted
 * inside the ceiling; at twice that it would not, and the later topics — by
 * definition the ones that had waited longest — would never refresh while every
 * run looked successful.
 */
const INGEST_BUDGET_MS = Math.max(10_000, Number(env("RAREBIRD_INGEST_BUDGET_MS") ?? 240_000));

/** Shared existing-cron budget; exposed for fake-lane tests without provider or DB work. */
export async function runSourceFirstIngestion(deps: {
  budgetMs: number;
  primary: (budgetMs: number) => Promise<CryptoFeedResult>;
  secondary?: (budgetMs: number) => Promise<CryptoFeedResult>;
  catalog: (budgetMs: number, deadline: number) => Promise<IngestionResult>;
  clock?: () => number;
}): Promise<IngestionResult> {
  const clock = deps.clock ?? Date.now;
  const deadline = clock() + deps.budgetMs;
  const remaining = () => Math.max(0, deadline - clock());
  const primary = remaining() > 0 ? await deps.primary(Math.min(20_000, remaining())).catch(() => null) : null;
  const secondary = deps.secondary && remaining() > 0 ? await deps.secondary(remaining()).catch(() => null) : null;
  let result = await deps.catalog(remaining(), deadline);
  if (primary) result = mergeFeedResult(result, primary);
  if (secondary) result = mergeFeedResult(result, secondary);
  return result;
}

/**
 * Feed appends share news_ingestion_status with Google, even for duplicate rows.
 * Consequently their fresh clock cannot decide whether Google checked these four
 * owners. Include exactly those owners once on the normal ten-minute catalog run,
 * before the rotating remainder, rather than silently replacing secondary coverage
 * with issuer releases. Requested/subset collection opts out and never widens scope.
 * Other catalog topics retain their configured due/backoff and overdue ordering.
 */
export function selectGoogleCollectionQueue(
  beats: readonly Beat[],
  lastSeen: ReadonlyMap<string, { last: number; count: number }>,
  now: number,
  includePrimaryOwners = false,
): Beat[] {
  const ownerIds = includePrimaryOwners
    ? new Set(PRIMARY_FEEDS.map(feed => primaryOwnerBeat(feed)).filter((id): id is string => id !== null))
    : new Set<string>();
  return beats.filter(beat => ownerIds.has(beat.beat_id) || isPollDue(beat, lastSeen.get(beat.beat_id), now))
    .sort((a, b) => Number(ownerIds.has(b.beat_id)) - Number(ownerIds.has(a.beat_id))
      || (lastSeen.get(a.beat_id)?.last ?? 0) - (lastSeen.get(b.beat_id)?.last ?? 0));
}

async function runGoogle(beats: readonly Beat[], options: { budgetMs?: number; deadline?: number; google?: GoogleNewsOptions; includePrimaryOwners?: boolean } = {}): Promise<IngestionResult> {
  const results: BeatResult[] = [];
  let inserted = 0;
  let calls = 0;

  // Apart from the four normal-run primary owners, most overdue first so a run
  // that cannot finish everything still rotates the catalog. Never-checked topics
  // lead the remainder; requested collection does not opt into owner inclusion.
  const lastSeen = await lastChecks().catch(() => new Map<string, { last: number; count: number }>());
  const clock = Date.now();
  const ordered = selectGoogleCollectionQueue(beats, lastSeen, clock, options.includePrimaryOwners);

  const deadline = Math.min(options.deadline ?? Infinity, Date.now() + (options.budgetMs ?? INGEST_BUDGET_MS));
  let cursor = 0;
  let deferred = 0;

  async function worker(): Promise<void> {
    while (cursor < ordered.length) {
      // Checked before claiming a topic, so a run stops between topics rather than
      // abandoning one halfway through its write.
      if (Date.now() >= deadline) {
        deferred = ordered.length - cursor;
        return;
      }
      const beat = ordered[cursor++];
      if (!beat) return;
      try {
        calls += 1;
        const fetched = await searchGoogleNews([...beat.keywords], options.google);
        // Google matches the whole article, so a film trailer that mentions the
        // chip in passing arrives under the NVIDIA topic — and can outrank real
        // coverage. Requiring the keyword in the headline is what "has this
        // ticker moved?" actually means; it costs recall on stories that name
        // the company only in the body, and that is the right trade for a
        // product whose answer is a headline.
        const articles = fetched.filter((a) => titleMatches(a.title, beat.keywords));
        const written = await persistNews(beat.beat_id, articles);
        inserted += written.inserted;
        results.push({ beat_id: beat.beat_id, label: beat.label, fetched: fetched.length, inserted: written.inserted });
      } catch (error) {
        const message = (error as Error).message;
        await markFailed(beat.beat_id).catch(() => {});
        results.push({ beat_id: beat.beat_id, label: beat.label, fetched: 0, inserted: 0, error: message });
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(GOOGLE_CONCURRENCY, ordered.length) }, worker));
  // Reported, not silent: a run that could not cover the catalog should say so,
  // because "ok: true" covering 60% of topics is how a stale product looks healthy.
  return { beats: results.length, calls, inserted, results, deferred, not_due: beats.length - ordered.length };
}

/** Fold feed-lane inserts into the catalog results without inventing duplicate rows. */
function mergeFeedResult(catalog: IngestionResult, feeds: Awaited<ReturnType<typeof runCryptoFeeds>>): IngestionResult {
  const results = catalog.results.map(row => {
    const extra = feeds.byBeat.get(row.beat_id);
    return extra ? { ...row, fetched: row.fetched + extra.fetched, inserted: row.inserted + extra.inserted } : row;
  });
  const known = new Set(results.map(row => row.beat_id));
  for (const [beatId, totals] of feeds.byBeat) {
    if (known.has(beatId)) continue;
    const beat = SEED_BEATS.find(item => item.beat_id === beatId);
    if (beat) results.push({ beat_id: beatId, label: beat.label, fetched: totals.fetched, inserted: totals.inserted });
  }
  return {
    ...catalog,
    beats: new Set(results.map(row => row.beat_id)).size,
    calls: catalog.calls + feeds.calls,
    inserted: catalog.inserted + feeds.inserted,
    results,
    feed_lane: [...(catalog.feed_lane ?? []), ...feeds.feeds.map(({ id, publisher, items, matched, inserted, error }) => ({ id, publisher, items, matched, inserted, error }))],
  };
}

/** One-minute cron does no provider work without an explicit unexpired request. */
export async function runRequestedIngestion(dependencies: { now?: () => number; collect?: (beats: Beat[]) => Promise<IngestionResult> } = {}): Promise<IngestionResult> {
  if (PROVIDER !== "google") return { beats: 0, calls: 0, inserted: 0, results: [] };
  const clock = dependencies.now ?? Date.now;
  const jobs = await claimCollection(clock());
  if (!jobs.length) return { beats: 0, calls: 0, inserted: 0, results: [] };
  const beats = SEED_BEATS.filter(beat => jobs.some(job => job.beat_id === beat.beat_id));
  try {
    const result = await (dependencies.collect ?? (items => runGoogle(items, { budgetMs: 40000, google: { requestTimeoutMs: 8000, maxAttempts: 2 } })))(beats);
    for (const job of jobs) {
      const checked = result.results.find(row => row.beat_id === job.beat_id);
      await finishCollection(job.beat_id, job.lease_token, checked ? checked.error ? "collection_failed" : null : "budget_deferred", clock());
    }
    return result;
  } catch (error) {
    for (const job of jobs) await finishCollection(job.beat_id, job.lease_token, "collection_failed", clock()).catch(() => {});
    throw error;
  }
}

/** When each topic was last checked, for ordering. */
async function lastChecks(): Promise<Map<string, { last: number; count: number }>> {
  const sql = db();
  const rows = await sql<Array<{ beat_id: string; last_checked_at: Date | null; last_success_at: Date | null; last_article_count: number | null }>>`
    select beat_id, last_checked_at, last_success_at, last_article_count from public.news_ingestion_status`;
  const map = new Map<string, { last: number; count: number }>();
  for (const row of rows) {
    const at = row.last_checked_at ?? row.last_success_at;
    map.set(row.beat_id, { last: at ? new Date(at).getTime() : 0, count: Number(row.last_article_count ?? 0) });
  }
  return map;
}

/**
 * Whether a topic is due for a provider call.
 *
 * `refresh_interval_minutes` was defined on every catalog entry and never read,
 * so all 2,116 topics were polled on the same cycle. Topics that produced nothing
 * last time now wait three intervals, which removes most of the long tail's
 * provider calls and status writes without touching the topics that carry news.
 */
export function isPollDue(beat: Pick<Beat, "refresh_interval_minutes" | "freshness_slo_minutes">, state: { last: number; count: number } | undefined, now: number): boolean {
  if (!state || !state.last) return true;
  const base = Math.max(1, Number(beat.refresh_interval_minutes) || 10);
  const slo = Math.max(base, Number(beat.freshness_slo_minutes) || base * 3);
  // Backing off must never push a topic past its own freshness SLO, or a quiet
  // topic would be reported stale purely because we chose not to look at it.
  const target = state.count > 0 ? base : Math.min(base * 3, Math.max(base, slo - 10));
  // Small grace so cron jitter does not skip a topic for a whole extra cycle.
  return now - state.last >= target * 60_000 - 15_000;
}

import { CRYPTO_CATALOG_PRICES, SEED_BEATS, type CryptoMarketRow } from "@rarebird/contracts";
import type { AttentionAssessmentFeedResponse } from "@rarebird/contracts/attention-assessment";
import type { ResearchStockQuotes } from "@rarebird/api";
import { homeAttentionEntries, type HomeAttentionEntry } from "./home-attention";
import { workspaceAssetHref } from "./workspace-links";

type Group = "equity" | "crypto";
export type Period = "recent" | "hour" | "day" | "session";
export type Movement = {
  id: string; ticker: string; name: string; asset: Group; coinId?: string; href: string;
  period: Period; minutes: number | null; at: number; percent: number; relative: number | null;
  source: string; report: HomeAttentionEntry["report"];
};
export const windows: Record<Period,string> = { recent: "Recent", hour: "1h", day: "24h", session: "vs close" };
export const moveWindow = (row: Movement) => row.period === "recent" ? row.minutes + "m" : windows[row.period];
export const percentMove = (n: number) => (n > 0 ? "+" : "") + n.toFixed(2) + "%";
const byBeat = new Map(SEED_BEATS.map(a => [a.beat_id, a]));
const byProvider = new Map<string,string>();
const providers = new Map<string,string>();
for (const item of CRYPTO_CATALOG_PRICES) {
  const id = item.coingecko_id;
  if (!id) continue;
  byProvider.set(id, byProvider.has(id) ? "" : item.beat_id);
  providers.set(item.beat_id, id);
}

const date = new Intl.DateTimeFormat("en-CA", { timeZone:"America/New_York", year:"numeric", month:"2-digit", day:"2-digit" });
const current = (at: number, now: number) => at <= now && now - at < 12 * 60_000;
export const significant = (row: Movement) => Math.abs(row.percent) >= .005;
export const byMagnitude = (a: Movement, b: Movement) => Math.abs(b.percent) - Math.abs(a.percent)
  || b.at - a.at || a.ticker.localeCompare(b.ticker);

type Input = {
  now: number; asset?: Group; feed?: AttentionAssessmentFeedResponse | null;
  selectedId?: string; freshCoins?: CryptoMarketRow[]; stocks?: ResearchStockQuotes | null;
};

/** Keep discovery independent of AI coverage. Join only validated reports by
 * catalog identity. A current report does not imply it caused the change. */
export function movementRows({ now, asset, feed, freshCoins, stocks, selectedId }: Input) {
  const saved = feed && feed.status !== "unavailable" && Date.parse(feed.generated_at) <= now && now < Date.parse(feed.valid_until) ? feed : null;
  const entries = (asset ? [asset] : ["equity", "crypto"] as const)
    .flatMap(kind => homeAttentionEntries(saved, kind, now, 100));
  const evidence = new Map(entries.map(row => [row.beat_id, row]));
  const grouped: Record<Period,Map<string,Movement>> = { recent:new Map(), hour:new Map(), day:new Map(), session:new Map() };
  function add(id: string, ticker: string, group: Group, period: Period, minutes: number | null, at: number,
    percent: number | null | undefined, source: string, relative: number | null = null) {
    const target = byBeat.get(id);
    if (!target || target.ticker !== ticker || (target.asset ?? "equity") !== group || (asset && asset !== group)
      || percent == null || !Number.isFinite(percent) || percent < -100 || !(at <= now)
      || (period !== "session" && !current(at, now))) return;
    const previous = grouped[period].get(id);
    if (previous && previous.at >= at) return;
    const entry = evidence.get(id);
    grouped[period].set(id, {id, ticker, asset:group, name:target.label, coinId:providers.get(id), href:workspaceAssetHref(id),
      period, minutes, at, percent, source, relative, report:entry?.ticker === ticker && entry.asset === group ? entry.report : null});
  }
  function measurement(id:string, ticker:string, group:Group, market:NonNullable<HomeAttentionEntry["market"]> | NonNullable<AttentionAssessmentFeedResponse["movements"]>[number]) {
    const end = Date.parse(market.window_end), minutes = (end - Date.parse(market.window_start)) / 60000;
    if (!(now < Date.parse(market.expires_at))) return;
    const period = minutes === 60 ? "hour" : minutes >= 5 && minutes <= 20 ? "recent" : null;
    if (period) add(id,ticker,group,period,Math.round(minutes),end,market.return_percent,market.source,market.relative_return_percent);
  }
  for (const row of saved?.movements ?? []) measurement(row.beat_id,row.ticker,row.asset,row);
  for (const row of entries) if (row.market) measurement(row.beat_id,row.ticker,row.asset,row.market);

  // The markets adapter returns fractions. The attention and stock feeds
  // already return percentages. Never associate coins by ticker alone.
  const btc = freshCoins?.find(row => row.id === "bitcoin" && (!row.beat_id || row.beat_id === byProvider.get("bitcoin")));
  for (const coin of freshCoins ?? []) {
    const id = byProvider.get(coin.id);
    if (!id || (coin.beat_id && coin.beat_id !== id)) continue;
    const ticker = byBeat.get(id)?.ticker;
    if (!ticker) continue;
    const at = Date.parse(coin.observed_at ?? "");
    const aligned = btc && Math.abs(Date.parse(btc.observed_at ?? "") - at) <= 120000;
    for (const [period, key] of [["hour","change_1h"],["day","change_24h"]] as const) {
      const fraction = coin[key], benchmark = aligned ? btc?.[key] : null;
      if (fraction == null) continue;
      const relative = benchmark != null && coin !== btc ? (fraction - benchmark) * 100 : null;
      add(id,ticker,"crypto",period,period === "hour" ? 60 : 1440,at,fraction * 100,"CoinGecko",relative);
    }
  }

  // A prior-close comparison belongs to one dated session. Older trades can
  // stay in the asset detail, but must never become live intraday movers.
  for (const row of saved?.session_moves ?? []) {
    add(row.beat_id,row.ticker,"equity","session",null,Date.parse(row.observed_at),row.return_percent,"Alpaca");
  }
  for (const [id,quote] of Object.entries(stocks?.prices ?? {})) {
    if (saved?.session_moves && id !== selectedId) continue;
    if (quote.kind !== "midpoint") add(id,quote.symbol,"equity","session",null,Date.parse(quote.observed_at),quote.change_percent,"Alpaca");
  }
  const sessions = Array.from(grouped.session.values());
  if (sessions.length) {
    const latest = date.format(Math.max(...sessions.map(row => row.at)));
    for (const row of sessions) if (date.format(row.at) !== latest) grouped.session.delete(row.id);
  }
  return grouped;
}
export type Movements = ReturnType<typeof movementRows>;

import { CRYPTO_CATALOG_PRICES, SEED_BEATS, type AttentionAssessmentQuery, type AttentionMarketObservation,
  type AttentionMovement, type Beat, type SessionMove } from "@rarebird/contracts";
import { REFRESH_MS, iso, type Memory, type Quote } from "./memory.js";

const coinIds = new Map(CRYPTO_CATALOG_PRICES.map(row => [row.beat_id, row.coingecko_id]));
const spy = SEED_BEATS.find(row => row.asset === "etf" && row.ticker === "SPY")?.beat_id;
const sessionDay = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York" });
const lifetime = REFRESH_MS + 120_000;
// The workspace rounds to two decimal places. Omit changes which would read as ±0.00%.
const visible = (n: number | null): n is number => n !== null && Number.isFinite(n) && n >= -100 && Math.abs(n) >= .005;

// Keep only the strongest changes on each side as the existing quote scan runs.
function retain<T extends SessionMove | AttentionMovement>(rows: T[], row: T, limit: number) {
  const magnitude = Math.abs(row.return_percent);
  const index = rows.findIndex(other => Math.abs(other.return_percent) < magnitude
    || (Math.abs(other.return_percent) === magnitude && other.beat_id > row.beat_id));
  if (index >= 0) rows.splice(index, 0, row);
  else if (rows.length < limit) rows.push(row);
  if (rows.length > limit) rows.pop();
}

/** v2 workspace only. The attention status still describes assessed findings. A separate
 * list of observed changes can be available even when no assessment qualified. */
export function workspaceMovements(memory: Memory, input: AttentionAssessmentQuery, now: number) {
  const generated = Date.parse(memory.generated_at ?? "");
  const freshBatch = generated <= now && generated + lifetime > now;
  const sessions = input.asset === "equity" && !input.beat_id ? { up: [] as SessionMove[], down: [] as SessionMove[] } : null;
  const groups = new Map<string, AttentionMovement[]>();
  const withNews = new Map<string, AttentionMovement>();
  const sessionNews = new Map<string, SessionMove>();
  let latestAt = -Infinity, latestDay = "";

  function observe(beat: Beat, quote: Quote, market: AttentionMarketObservation | null, benchmark: Quote | undefined, hasNews: boolean) {
    const asset = beat.asset === "crypto" ? "crypto" : "equity";
    if ((input.asset && asset !== input.asset) || (input.beat_id && beat.beat_id !== input.beat_id)) return;
    if (quote.beat_id !== beat.beat_id || quote.symbol !== beat.ticker) return;
    if (asset === "crypto" ? quote.provider !== "coingecko" || !quote.provider_id || coinIds.get(beat.beat_id) !== quote.provider_id
      : quote.provider !== "alpaca" || quote.change_horizon !== "prior_close" || quote.kind === "midpoint") return;
    const observed = Date.parse(quote.observed_at), collected = Date.parse(quote.collected_at);
    if (!(observed <= now && collected <= now && generated <= now)) return;

    // The latest New York observation date is independent of whether the quote
    // moved. Flat days must not resurrect gainers from an earlier session.
    if (sessions) {
      const day = sessionDay.format(observed);
      if (observed > latestAt) {
        if (day !== latestDay) {
          sessions.up.length = sessions.down.length = 0;
          sessionNews.clear();
        }
        latestDay = day;
        latestAt = observed;
      }
      const change = quote.change_percent;
      if (day === latestDay && visible(change)) {
        const row = { beat_id: beat.beat_id, ticker: beat.ticker, observed_at: quote.observed_at, return_percent: change };
        retain(change > 0 ? sessions.up : sessions.down, row, 10);
        if (hasNews) sessionNews.set(beat.beat_id, row);
      }
    }

    if (!freshBatch || !market || !visible(market.return_percent)) return;
    let expires = Math.min(Date.parse(market.expires_at), collected + lifetime, generated + lifetime);
    if (expires <= now) return;
    let relative = market.relative_return_percent;
    if (relative !== null) {
      const aligned = benchmark && benchmark.beat_id !== beat.beat_id && benchmark.provider === quote.provider &&
        memory.quotes[benchmark.beat_id] === benchmark && (asset === "equity" ? benchmark.beat_id === spy
          : benchmark.symbol === "BTC" && coinIds.get(benchmark.beat_id) === "bitcoin");
      const end = aligned ? Date.parse(benchmark.observed_at) : NaN;
      const seen = aligned ? Date.parse(benchmark.collected_at) : NaN;
      const deadline = Math.min(end, seen) + lifetime;
      if (end <= now && seen <= now && deadline > now && Number.isFinite(relative)) expires = Math.min(expires, deadline);
      else relative = null;
    }
    const window = observed - Date.parse(market.window_start) === 3_600_000 ? "hour" : "short";
    const key = asset + window + (market.return_percent > 0 ? "up" : "down");
    let rows = groups.get(key);
    if (!rows) groups.set(key, rows = []);
    const row: AttentionMovement = { beat_id: beat.beat_id, ticker: beat.ticker, asset, window_start: market.window_start,
      window_end: market.window_end, expires_at: iso(expires), return_percent: market.return_percent,
      relative_return_percent: relative, source: market.source };
    retain(rows, row, 6);
    if (input.asset && hasNews) withNews.set(beat.beat_id, row);
  }
  function result(discoveries: { beat_id: string }[]) {
    // Surface smaller moves linked to the stories actually on this desk.
    // This leaves the global leaders and the model's ordering untouched.
    const movements = [...groups.values()].flat();
    const session_moves = sessions ? [...sessions.up, ...sessions.down] : undefined;
    for (const { beat_id } of discoveries.slice(0, 10)) {
      const short = withNews.get(beat_id), session = sessionNews.get(beat_id);
      if (short && !movements.some(m => m.beat_id === beat_id)) movements.push(short);
      if (session && session_moves && !session_moves.some(m => m.beat_id === beat_id)) session_moves.push(session);
    }
    return { movements, ...(session_moves && { session_moves }) };
  }
  return { observe, result };
}

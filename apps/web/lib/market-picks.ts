import { comparableMarket } from "./compare-odds";
import { openPolymarketMarkets, POLYMARKET_SNAPSHOT_MS } from "./home-polymarket";
import { pairedOdds } from "./paired-odds";
import type { PredictionMarket } from "./prediction-evidence";
import type { OpeningCandidate } from "./prediction-openings";

export function marketPicks(
  snapshot: { markets?: PredictionMarket[]; generated_at?: string; polymarket?: { status?: string; generated_at?: string } } | null | undefined,
  candidates: OpeningCandidate[],
  now: number,
) {
  const observedAt = snapshot?.polymarket?.generated_at ?? snapshot?.generated_at ?? "";
  const time = Date.parse(observedAt);
  if (!Array.isArray(snapshot?.markets) || snapshot.polymarket?.status === "unavailable"
    || !(time <= now && now < time + POLYMARKET_SNAPSHOT_MS)) return [];

  const linked = new Map(candidates.filter(row => row.kind === "polymarket" && row.evidence.length
    && Date.parse(row.expiresAt ?? "") > now).map(row => [row.id, row]));
  // Show comparable books first, largest ask difference first. Keep the
  // reporting and activity order for ties and questions with no fresh pair.
  const ranked = openPolymarketMarkets(snapshot.markets.slice(0, 200), now)
    .filter(comparableMarket).map(market => {
      const row = linked.get("polymarket:" + market.id);
      const yes = market.outcomes[0]!.price;
      const change = market.price_change_1d;
      const move = change != null && Number.isFinite(change) && yes - change >= 0 && yes - change <= 1 ? change : null;
      const report = row?.expiresAt ? { ...row.evidence[0]!, expires_at: row.expiresAt } : undefined;
      const rank = (report ? 2 : 0) + Math.min(0.5, Math.abs(move ?? 0)) + Math.min(yes, 1 - yes);
      return { market, observedAt, report, rank, move, yes, pair: pairedOdds(market, observedAt, now) };
    }).filter(pick => pick.yes > 0 && pick.yes < 1).sort((a, b) =>
      Number(!!b.pair) - Number(!!a.pair)
      || Math.abs(b.pair?.gap ?? 0) - Math.abs(a.pair?.gap ?? 0)
      || b.rank - a.rank);
  const events = new Set<string>(), questions = new Set<string>();
  return ranked.filter(({ market }) => {
    const event = (market.event_slug || market.slug).trim().toLowerCase();
    const question = market.question.trim().toLowerCase().replace(/\s+/g," ");
    if (events.has(event) || questions.has(question)) return false;
    events.add(event);
    questions.add(question);
    return true;
  }).slice(0, 9);
}

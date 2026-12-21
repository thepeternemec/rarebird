import type { HyperliquidPublicPerp, HyperliquidWorkspaceContract, HyperliquidWorkspaceSnapshot } from "@rarebird/api";
import type { AttentionAssessmentFeedResponse, PriceWatch } from "@rarebird/contracts/attention-assessment";
import type { OpeningCandidate } from "./prediction-openings";
import { hyperliquidAt, hyperliquidWorkspaceHref } from "./market-workspace";
import { currentPairing, currentPriceWatch, currentSampleWatch, freshHeadline, isPriceRecap } from "./home-attention";

const minute = 60_000;
const num = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const delta = (a: number, b: number) => (b / a - 1) * 100;
const asset = (row: OpeningCandidate) => row.kind === "crypto" || row.kind === "stock";

const normalize = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const isRecap = (row: OpeningCandidate) => row.development?.phase === "moving" || isPriceRecap(row.evidence[0]?.title ?? "");
export const isDeveloping = (row: OpeningCandidate) => !!row.development && !isRecap(row);

/** The story index deduplicates headlines, but has no price-only findings.
 * Preserve the saved priority order in each stream. Only rotate ordinary
 * reports, after every active development has had its place. */
export function marketAttention(rows: OpeningCandidate[], stories: OpeningCandidate[]) {
  const accepted = new Set(stories);
  const news = rows.filter(row => asset(row) && accepted.has(row));
  const developing = news.filter(isDeveloping);
  const measured = rows.filter(row => asset(row) && row.change != null);
  const reports = news.filter(row => !isDeveloping(row) && row.change == null && !isRecap(row));
  const moves = measured.filter(row => !isDeveloping(row) && (!row.evidence.length || accepted.has(row)));
  const firstKind = reports[0]?.kind;
  const first = reports.filter(row => row.kind === firstKind);
  const second = reports.filter(row => row.kind !== firstKind);
  const ranked = [...developing];
  for (let i = 0; i < Math.max(moves.length, first.length, second.length); i++) {
    for (const stream of [moves, first, second]) if (stream[i]) ranked.push(stream[i]!);
  }
  ranked.push(...news.filter(row => row.change == null && isRecap(row)));
  return { ranked, developing, measured, news };
}

const clock = (at: string) => new Date(at).toISOString().slice(11, 16);
export function rangeLabel(percent: number) {
  return percent > 0 && percent < .01 ? "Under 0.01%" : percent >= .495 ? "Under 0.5%" : percent.toFixed(2) + "%";
}
function describeCloses(prices: PriceWatch["minute_prices"]) {
  const range = rangeLabel(prices.range_percent);
  const priceWindow = `${prices.count} one-minute closes (${clock(prices.from)}–${clock(prices.through)} UTC)`;
  return { range, description: `Hyperliquid perp range · ${range} across ${priceWindow}.` };
}

export function storyPriceWatch(row: OpeningCandidate, now: number) {
  if (!asset(row) || !isDeveloping(row) || !(Date.parse(row.expiresAt ?? "") > now)) return;
  const sample = currentSampleWatch(row.development, row.evidence[0], now,
    row.kind === "crypto" ? "crypto" : "equity", row.id.slice("asset:".length));
  if (sample) {
    const points = sample.observations;
    const range = rangeLabel(sample.range_percent);
    const source = { coingecko: "CoinGecko", alpaca_iex: "Alpaca IEX", alpaca_sip: "Alpaca SIP" }[sample.source];
    const interval = clock(points[0]!) + "–" + clock(points.at(-1)!) + " UTC";
    return { label: "Sampled range", range, description: `${points.length} ${source} prices spanned ${range.toLowerCase()} around publication (${interval}). Moves between samples may be missed. Odds unverified.` };
  }
  if (row.kind !== "crypto") return;
  const watch = currentPriceWatch(row.development, row.evidence[0], now);
  if (!watch) return;
  const { range, description } = describeCloses(watch.minute_prices);
  return { label: "1m close range", range, description: description + " Odds unverified." };
}

export function storyPairing(row: OpeningCandidate, now: number) {
  if (row.kind !== "crypto" || !isDeveloping(row) || !(Date.parse(row.expiresAt ?? "") > now)) return;
  const pair = currentPairing(row.development, row.evidence[0], now);
  if (!pair) return;
  const venue = pair.venues.map(v => v === "polymarket" ? "Polymarket" : "Hyperliquid").join(" and ");
  const time = clock(pair.observed_at);
  const prices = pair.minute_prices;
  if (!prices) return { venue, time };
  const { range, description: measured } = describeCloses(prices);
  const description = `${measured} Sampled odds on ${venue} varied by less than 2 points through ${time} UTC.`;
  return { venue, time, minute: { range, description } };
}

// A shared report alone can join unrelated assets. Require the same asset in
// the question, too. Never match short stock symbols such as F or ON as prose.
function sameSubject(assetRow: OpeningCandidate, contract: OpeningCandidate) {
  if (contract.kind === "hyperliquid") return assetRow.kind === "crypto" && contract.subject.split(" · ")[0] === assetRow.subject;
  const question = " " + normalize(contract.title) + " ";
  if (/\b(?:bitcoin cash|wrapped bitcoin|ethereum classic)\b/i.test(contract.title)) return false;
  const label = normalize(assetRow.subjectName);
  return (label.length >= 4 && question.includes(" " + label + " ")) ||
    (assetRow.kind === "crypto" && assetRow.subject.length >= 3 && question.includes(" " + normalize(assetRow.subject) + " "));
}

export function storyIndex(rows: OpeningCandidate[], now = Date.now()) {
  const links = new Map<string, OpeningCandidate[]>();
  const seen = new Set<string>();
  const seenHeadlines = new Set<string>();
  const stories: OpeningCandidate[] = [];
  const contracts = [...new Map(rows.filter(row => !asset(row)).map(row => [row.id, row])).values()];
  for (const row of rows.filter(asset)) {
    const report = row.evidence[0];
    if (!report) continue;
    const matches = contracts.filter(c => c.evidence.some(r => r.report_id === report.report_id) && sameSubject(row, c));
    if (matches.length) links.set(row.id, matches);
  }
  // Prefer one asset view per source. A duplicated report across strikes or
  // tickers must never multiply the apparent number of independent signals.
  for (const row of [...rows.filter(asset), ...contracts]) {
    const report = row.evidence[0];
    if (!report) continue;
    const headline = normalize(report.title);
    if (seen.has(report.report_id) || (headline.length > 25 && seenHeadlines.has(headline))) continue;
    seen.add(report.report_id);
    seenHeadlines.add(headline);
    stories.push(row);
  }
  const tier = (row: OpeningCandidate) => {
    if (isRecap(row)) return 0;
    if (storyPairing(row, now)) return 8;
    if (storyPriceWatch(row, now)) return 7;
    if (/\.\.\.$|…$/.test(row.title.trim())) return 1;
    if (row.development) return 6;
    const report = row.evidence[0];
    if (row.kind === "crypto" && report?.scores && freshHeadline(report.title, report.published_at, report.scores, now)) return 5;
    if (links.has(row.id)) return 4;
    if (row.kind === "crypto" && (row.evidence[0]?.scores?.materiality ?? 0) >= .55) return 3;
    return asset(row) ? 2 : 1;
  };
  stories.sort((a, b) => tier(b) - tier(a) || Date.parse(b.evidence[0]!.published_at) - Date.parse(a.evidence[0]!.published_at)
    || b.priority - a.priority);
  return { stories, links };
}

export function evidenceTiming(row: OpeningCandidate, feed: AttentionAssessmentFeedResponse | null | undefined, now: number) {
  const lead = row.evidence[0];
  if (!asset(row) || !lead) return null;
  const reportAt = Date.parse(lead.published_at);
  if (!feed || !(Date.parse(feed.valid_until) > now)) return null;
  const assessment = feed.ranking.find(item => row.id === "asset:" + item.beat_id && item.ticker === row.subject
    && item.news.some(n => n.report_id === lead.report_id && Date.parse(n.published_at) === reportAt) && Date.parse(item.expires_at) > now);
  const market = assessment?.market;
  if (!market || !row.change || !(Date.parse(market.expires_at) > now) || !(Date.parse(market.observed_at) <= now)) return null;
  const start = Date.parse(market.window_start), end = Date.parse(market.window_end);
  if (!(reportAt <= now && end <= now && start < end && end <= Date.parse(market.observed_at))) return null;
  const minutes = Math.max(1, Math.round((end - start) / minute));
  if (end <= reportAt) return { phase: "before", label: "Before publication", minutes, start, end };
  if (start < reportAt) return { phase: "overlap", label: "Overlaps publication", minutes, start, end };
  return { phase: "after", label: "After publication", minutes, start, end };
}

export function storyCue(row: OpeningCandidate, phase?: string) {
  if (isRecap(row)) return "Recap";
  if (phase === "before") return "Awaiting reaction";
  if (row.development?.phase === "follow_up") return "Follow-up";
  if (row.development) return "Developing";
  return "News";
}

export function nextCheck(row: OpeningCandidate) {
  const title = row.evidence[0]?.title ?? "";
  const saved = row.development?.next_check;
  if (saved && !/primary source confirming the terms and timing/i.test(saved)) return saved;
  if (/\b(?:USDT|USDC|stablecoin|tether)\b/i.test(title) && /reserves?|backing|behind|attestation/i.test(title))
    return "Check the issuer’s next reserve report for a change in backing per token.";
  if (/\b(?:ETF|fund filing|S-1)\b/i.test(title)) return "Check the fund filing for an effective date and the assets it actually holds.";
  if (/\b(?:liquidat\w+|shorts|squeeze)\b/i.test(title)) return "Watch whether open interest rebuilds while the price holds its move.";
  if (/\b(?:upgrade|hard fork|proposals?)\b/i.test(title)) return "Check which changes make the release and when they activate.";
  if (/\b(?:ruling|lawsuit|court|approval)\b/i.test(title)) return "Check the decision for conditions, an effective date or a pending appeal.";
  if (/\b(?:deal|buyout|acqui\w+|merger)\b/i.test(title)) return "Check the filing for remaining approvals and the expected closing date.";
  if (/\b(?:revenue|guidance|quarter|earnings)\b/i.test(title)) return "Compare the company’s outlook with its previous guidance.";
  if (/\brecalls?\b/i.test(title)) return "Check which products are affected, when a fix is due and what it could cost.";
  if (/\b(?:breach|exploit|hack)\b/i.test(title)) return "Look for a confirmed scope and an estimate of the financial impact.";
  if (/\b(?:layoffs?|severance|job cuts|redundan(?:cy|cies)|workforce reductions?)\b/i.test(title))
    return "Check how many jobs are affected and whether the company discloses restructuring costs.";
  if (row.kind === "crypto" && /\b(?:sanctions?|restrictions?|restricts?|freezes?|blacklist(?:s|ed)?)\b/i.test(title))
    return "Check which accounts are affected and whether the restrictions cover withdrawals or trading.";
  if (row.kind === "crypto" && /\b(?:netflows?|inflows?|outflows?)\b/i.test(title))
    return "Compare the next exchange flow with trading volume to see if the shift persists.";
  if (/\b(board|leadership|directors?)\b/i.test(title)) return "Check the filing for changes in voting control or capital allocation.";
  if (/\btargets?\b/i.test(title)) return "Compare the target and its deadline with the company’s previous guidance.";
  return saved ?? row.guidance.nextCheck;
}

// Use exactly the same observations for the two returns. Never compare a
// 24-hour price move with a ten-minute open-interest change.
function position(row: HyperliquidPublicPerp, now: number) {
  if (!row || !["BTC","ETH","SOL","HYPE"].includes(row.ticker)) return null;
  const last = Date.parse(row.observed_at);
  if (!(last <= now) || now-last >= 12*minute || row.open_interest_unit !== "base_asset" || !row.ticker || !row.beat_id) return null;
  const points = new Map<number, { at: number; mark: number; oi: number }>();
  for (const item of [...(Array.isArray(row.mark_history) ? row.mark_history : []), row]) {
    if (!item) continue;
    const at = Date.parse(item.observed_at);
    if (at <= last && last - at <= 61 * minute && num(item.mark_price) && item.mark_price > 0 &&
      num(item.open_interest) && item.open_interest > 0) points.set(at, { at, mark: item.mark_price, oi: item.open_interest });
  }
  const ordered = [...points.values()].sort((a,b) => a.at - b.at);
  const first = ordered.at(0), end = ordered.at(-1);
  if (!first || !end || end.at !== last || last - first.at < minute) return null;
  const price = delta(first.mark, end.mark), interest = delta(first.oi, end.oi);
  if (!num(price) || !num(interest)) return null;
  // The worker checks closes separately for early news. Chart returns still use marks.
  const history = row.minute_closes;
  const minuteCloses = history && Number.isSafeInteger(history.start) && Array.isArray(history.closes)
    && history.closes.length === 61 && history.start + 60 * minute === Math.floor(last / minute) * minute
    && history.closes.every(v => num(v) && v > 0) ? history : undefined;
  return { ticker: row.ticker, id: row.beat_id, minuteCloses, minutes: Math.round((last - first.at) / minute), price, interest,
    observed: last, values: ordered.map(point => ({ at: point.at, price: point.mark, contracts: point.oi, mark: delta(first.mark, point.mark), oi: delta(first.oi, point.oi) })),
    divergent: Math.abs(interest) >= .05 && Math.abs(price) >= .05 && price * interest < 0 };
}
type Position = NonNullable<ReturnType<typeof position>>;

// A report can predate our earliest sample. Show the real interval and never
// backfill the publication price or describe a later move as caused by the story.
export function reportPosition(row: OpeningCandidate, positions: Position[]) {
  const lead = row.evidence[0];
  if (!lead || row.kind !== "crypto") return null;
  const perp = positions.find(p => row.id === "asset:" + p.id && p.ticker === row.subject);
  const published = Date.parse(lead.published_at);
  const first = perp?.values.find(p => p.at >= published);
  const last = perp?.values.at(-1);
  if (!first || !last || last.at - first.at < minute) return null;
  const price = delta(first.price,last.price), interest = delta(first.contracts,last.contracts);
  if (!num(price) || !num(interest)) return null;
  return { start:first.at, end:last.at, minutes:Math.round((last.at-first.at)/minute), price, interest };
}

function threshold(row: HyperliquidWorkspaceContract, now: number, positions: Position[]) {
  const near = row.signals?.near_threshold, quote = row.quote;
  if (row.side_label !== "Yes" || row.rule?.settlement_kind !== "mark" || row.rule.comparison !== "above" ||
    !near?.active || !num(near.distance_percent) || !num(near.reference_price) || near.reference_price <= 0 ||
    !(Date.parse(row.observed_at) <= now) || !row.rule?.settlement_reference || !(Number(row.threshold) > 0)) return null;
  const strike = Number(row.threshold);
  if (!num(strike) || Math.abs(100*(near.reference_price / strike - 1) - near.distance_percent) > .0001 ||
    Math.abs(near.distance_percent) > 1 || now - Date.parse(row.observed_at) >= 12*minute) return null;
  const pair = positions.find(p => p.id === row.beat_id && p.ticker === row.ticker &&
    p.observed === Date.parse(row.observed_at) && p.values.at(-1)?.price === near.reference_price);
  const samples = pair && pair.values.length >= 3 ? pair.values.map(p => ({ at: p.at, price: p.price })) : [];
  const flips = samples.slice(1).filter((p,i) => (samples[i]!.price > strike) !== (p.price > strike)).length;
  const validQuote = quote && num(quote.best_bid_cents) && num(quote.best_ask_cents) &&
    now - Date.parse(row.book_observed_at) < 12*minute && Date.parse(row.book_observed_at) <= now && num(quote.spread_cents) &&
    quote.spread_cents >= 0 && quote.spread_cents <= 100 && quote.best_bid_cents >= 0 && quote.best_ask_cents <= 100 &&
    Math.abs(quote.best_ask_cents - quote.best_bid_cents - quote.spread_cents) < .001 &&
    quote.best_ask_cents >= quote.best_bid_cents ? quote : null;
  const odds = row.signals.odds_moved;
  const move = odds && num(odds.change_pp) && Date.parse(odds.to_observed_at) === Date.parse(row.book_observed_at)
    && num(odds.elapsed_seconds) && odds.elapsed_seconds >= 30 && Math.abs(odds.change_pp) <= 100 ? odds : null;
  return { id: row.id, ticker: row.ticker, href: hyperliquidWorkspaceHref(row), threshold: strike, samples, flips, observed: Date.parse(row.observed_at),
    distance: near.distance_percent, reference: near.reference_price, rule: row.rule, expiry: row.expiry,
    spread: validQuote?.spread_cents ?? null, thin: validQuote?.thin_book?.active === true,
    insideSpread: !!validQuote && !!move && Math.abs(move.change_pp) < validQuote.spread_cents,
    move: move && validQuote ? { points: move.change_pp, minutes: Math.round(move.elapsed_seconds / 60) } : null };
}

export function derivatives(snapshot: HyperliquidWorkspaceSnapshot | null | undefined, now: number) {
  const active = hyperliquidAt(snapshot ?? null, now);
  const positions = (active?.perps ?? []).map(row => position(row, now)).filter(row => row !== null)
      .sort((a,b) => Number(b.divergent) - Number(a.divergent) || Math.abs(b.interest) - Math.abs(a.interest));
  return { positions,
    nearby: (active?.contracts ?? []).map(row => threshold(row, now, positions)).filter(row => row !== null)
      .sort((a,b) => b.flips - a.flips || Math.abs(a.distance) - Math.abs(b.distance)),
  };
}

import type { AttentionAssessment } from "@rarebird/contracts";
import type { HyperliquidWorkspaceContract } from "@rarebird/api";
import type { PredictionEvidence, PredictionMarket } from "./prediction-evidence";

export type GuidanceTone = "constructive" | "cautious" | "watch" | "unclear";
export type EvidenceQuality = "clear" | "developing" | "thin" | "unverified";

export type InvestorGuidance = {
  kind: "stock" | "crypto" | "hyperliquid" | "polymarket";
  subject: string;
  verdict: string;
  tone: GuidanceTone;
  headline: string;
  why: string;
  nextCheck: string;
  risk: string;
  quality: EvidenceQuality;
  qualityLabel: string;
  evidenceNote: string;
  method: string;
};

const clean = (value: string, limit = 520) => value.replace(/\s+/g, " ").trim().slice(0, limit);
// Keep the sign and direction in sync with what is visible at this precision.
export function signed(value: number, digits = 2) {
  const magnitude = Math.abs(value).toFixed(digits);
  return Number(magnitude) === 0 ? magnitude : (value < 0 ? "-" : "+") + magnitude;
}
const minutes = (start: string, end: string) => Math.max(0, Math.round((Date.parse(end) - Date.parse(start)) / 60_000));
const reportCount = (row: AttentionAssessment) => new Set(row.news.map(report => report.report_id)).size;
const usableMarket = (row: AttentionAssessment, now: number) => row.market && Date.parse(row.market.expires_at) > now
  && Date.parse(row.market.observed_at) <= now ? row.market : null;

/** Translate a saved TypeSafe finding into a concise research stance without inventing a probability. */
export function assetGuidance(row: AttentionAssessment | null, now: number): InvestorGuidance | null {
  if (!row || !Number.isFinite(now) || !Number.isFinite(Date.parse(row.evaluated_at)) || Date.parse(row.evaluated_at) > now
    || !Number.isFinite(Date.parse(row.expires_at)) || !(Date.parse(row.expires_at) > now)) return null;
  const market = usableMarket(row, now), direction = market?.direction ?? "flat", news = reportCount(row);
  const hasMarket = !!market && market.return_percent !== null, measured = hasMarket ? Math.abs(market!.return_percent!) : null;
  const conflicting = row.finding === "conflicting_evidence";
  let quality: EvidenceQuality = news > 0 && hasMarket ? news >= 2 ? "clear" : "developing" : news > 0 || hasMarket ? "developing" : "thin";
  if (conflicting) quality = "developing";
  const qualityLabel = quality === "clear" ? "Multiple inputs" : conflicting ? "Conflicting inputs" : quality === "developing" ? "Developing" : "Limited";
  const evidenceNote = `${news} accepted report${news === 1 ? "" : "s"}${measured === null ? " · no measured move" : ` · ${minutes(market!.window_start, market!.window_end) || "short"} min move ${signed(market!.return_percent!)}%`}`;
  const method = "This read is a translation of the saved TypeSafe attention finding, its accepted reporting and the measured market window. Evidence quality counts inputs; it is not a probability of a correct call. A nearby headline does not establish causation.";
  const why = clean(row.what_changed || row.why_now);
  const risk = clean(row.invalidation) || "No explicit invalidation was supplied. Treat this read as provisional until fresh evidence arrives.";
  const moveText = measured === null ? "There is no measured price move in this snapshot." : `The measured move is ${signed(market!.return_percent!)}% over ${minutes(market!.window_start, market!.window_end)} minutes.`;
  switch (row.finding) {
    case "news_supported_move": {
      const positive = direction === "up", negative = direction === "down";
      return { kind: row.asset === "crypto" ? "crypto" : "stock", subject: row.ticker,
        verdict: positive ? "Constructive" : negative ? "Defensive" : "Evidence aligned", tone: positive ? "constructive" : negative ? "cautious" : "watch",
        headline: positive ? "Reporting backs the advance" : negative ? "Reporting backs the selloff" : "Reporting and price are aligned",
        why, nextCheck: "Check whether the move already prices this in. Read the source before relying on the direction.",
        risk, quality, qualityLabel, evidenceNote, method };
    }
    case "news_without_response":
      return { kind: row.asset === "crypto" ? "crypto" : "stock", subject: row.ticker, verdict: "Awaiting repricing", tone: "watch",
        headline: "Relevant reporting has not moved the price yet", why,
        nextCheck: "Wait for price confirmation. A headline alone is not a trade.",
        risk, quality, qualityLabel, evidenceNote, method };
    case "unexplained_move":
      return { kind: row.asset === "crypto" ? "crypto" : "stock", subject: row.ticker, verdict: "Unexplained move", tone: "cautious",
        headline: "Price is moving without a confirmed catalyst", why: `${why} ${moveText}`.trim(),
        nextCheck: "Look for a primary filing or source before treating the move as a signal.",
        risk, quality, qualityLabel, evidenceNote, method };
    case "conflicting_evidence":
      return { kind: row.asset === "crypto" ? "crypto" : "stock", subject: row.ticker, verdict: "Evidence conflicts", tone: "unclear",
        headline: "Signals disagree — wait for clarity", why,
        nextCheck: "Wait for a second source or a clearer market response.",
        risk, quality, qualityLabel, evidenceNote, method };
    case "news_only":
      return { kind: row.asset === "crypto" ? "crypto" : "stock", subject: row.ticker, verdict: "Headline to verify", tone: "watch",
        headline: "Relevant reporting without a confirmed price signal", why,
        nextCheck: "Read the original report and wait for a clearer market response.",
        risk, quality, qualityLabel, evidenceNote, method };
    case "market_watch":
    default:
      return { kind: row.asset === "crypto" ? "crypto" : "stock", subject: row.ticker, verdict: "Market-only move", tone: "cautious",
        headline: "Price moved without a confirmed catalyst", why: `${why} ${moveText}`.trim(),
        nextCheck: "Look for fresh reporting or a filing that explains the move.",
        risk, quality, qualityLabel, evidenceNote, method };
  }
}

function duration(seconds: number | null | undefined) {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds <= 0) return "the measured window";
  return seconds >= 120 ? `${Math.round(seconds / 60)} minutes` : `${Math.round(seconds)} seconds`;
}
function liquidity(contract: HyperliquidWorkspaceContract) {
  const quote = contract.quote; if (!quote?.thin_book.active) return "";
  const parts = [];
  if (quote.thin_book.spread_above_3_cents) parts.push(`${quote.spread_cents.toFixed(1)}¢ spread`);
  if (quote.thin_book.offered_below_100_shares) parts.push(`${Number(quote.offered_shares.toFixed(1))} shares offered`);
  else parts.push(`${Number(quote.best_ask_shares.toFixed(1))} shares at the best ask`);
  return parts.join(" and ");
}

/** Deterministic, display-only interpretation of the normalized Hyperliquid snapshot. */
export function hyperliquidGuidance(contract: HyperliquidWorkspaceContract): InvestorGuidance {
  const quote = contract.quote, signals = contract.signals, move = signals.underlying_move, odds = signals.odds_moved;
  const basic = { kind: "hyperliquid" as const, subject: `${contract.ticker} · ${contract.side_label}`,
    method: "Derived from the saved midpoint, spread, depth, perp mark, funding and at most two book samples. The screens are deterministic display filters, not probabilities or forecasts. A thin book suppresses the worth-reviewing label." };
  const thin = liquidity(contract);
  const evidenceNote = !quote ? "No valid two-sided book" : !odds
    ? `One book sample${thin ? " · thin book" : ""} · need another`
    : move ? `${duration(odds.elapsed_seconds)} · mark and book aligned` : `${duration(odds.elapsed_seconds)} · book only, mark not aligned`;
  if (!quote) return { ...basic, verdict: "No read yet", tone: "unclear", headline: "A valid order book is unavailable",
    why: "Without a two-sided quote, Rarebird will not derive a midpoint, spread or edge.", nextCheck: "Refresh after the next saved batch.",
    risk: "Missing numbers are withheld, never filled from another venue.", quality: "thin", qualityLabel: "Insufficient data", evidenceNote };
  if (!odds) return { ...basic, verdict: "Still forming", tone: "watch", headline: "One book sample is not a signal yet",
    why: `The first book snapshot is stored${thin ? `, but liquidity is already thin: ${thin}` : ""}. Rarebird needs a second sample to compare odds and the underlying.`,
    nextCheck: "Refresh after the next saved batch to compare the odds.", risk: "Do not read direction into a single midpoint.",
    quality: "thin", qualityLabel: "Insufficient history", evidenceNote };
  if (quote.thin_book.active) {
    if (signals.worth_reviewing.suppressed_by_thin_book) return { ...basic, verdict: "Setup blocked by liquidity", tone: "cautious",
      headline: "The screen is met, but the book is too thin to use", why: `${move ? `${contract.ticker} moved ${Math.abs(move.change_percent).toFixed(2)}% while the midpoint changed ${Math.abs(odds.change_pp).toFixed(2)}pp. ` : ""}The book shows ${thin}.`,
      nextCheck: "Wait for a tighter spread and deeper offers before considering size.", risk: "A wide spread can erase any apparent edge. The midpoint may not be available.",
      quality: "thin", qualityLabel: "Liquidity warning", evidenceNote };
    return { ...basic, verdict: "Wait for liquidity", tone: "cautious", headline: "The quote is fragile, not a clean setup",
      why: `The midpoint moved ${signed(odds.change_pp)}pp over ${duration(odds.elapsed_seconds)} while the book shows ${thin}.`,
      nextCheck: "Wait for a tighter spread and deeper offers.", risk: "Displayed prices can disappear before a fill.",
      quality: "thin", qualityLabel: "Liquidity warning", evidenceNote };
  }
  if (signals.worth_reviewing.active) return { ...basic, verdict: "Worth investigating", tone: "constructive",
    headline: "The odds have not caught up with the underlying move", why: `${contract.ticker} moved ${signed(move!.change_percent)}% while the ${contract.side_label} midpoint moved only ${signed(odds.change_pp)}pp over ${duration(odds.elapsed_seconds)}. This meets the deterministic review screen.`,
    nextCheck: "Read the linked evidence and check the threshold and expiry before deciding anything.", risk: "This is a review flag, not proof of a mispricing. The move can reverse before expiry.",
    quality: "clear", qualityLabel: "Review screen met", evidenceNote };
  if (signals.near_threshold.active && move) return { ...basic, verdict: "Watch the threshold", tone: "watch",
    headline: `${contract.ticker} is ${Math.abs(signals.near_threshold.distance_percent!).toFixed(2)}% from the threshold`,
    why: `The underlying moved ${signed(move.change_percent)}% while the midpoint moved ${signed(odds.change_pp)}pp over ${duration(odds.elapsed_seconds)}. It does not yet meet the Worth reviewing screen.`,
    nextCheck: "Watch whether the mark holds above the threshold into expiry.", risk: "Being close is not a directional edge; a small move can flip the outcome.",
    quality: "developing", qualityLabel: "Developing", evidenceNote };
  if (Math.abs(odds.change_pp) >= 2) return { ...basic, verdict: "Crowd is repricing", tone: "watch",
    headline: `Odds moved ${signed(odds.change_pp)}pp without clear confirmation`, why: `${contract.ticker} moved ${move ? `${signed(move.change_percent)}%` : "without an aligned mark observation"} over the same window.`,
    nextCheck: "Wait for the underlying to confirm the move or for a matched report.", risk: "The crowd can reverse, and a midpoint is not a trade price.",
    quality: "developing", qualityLabel: "Developing", evidenceNote };
  return { ...basic, verdict: "No clear setup", tone: "unclear", headline: "Nothing in this contract passes the review screen",
    why: `${move ? `${contract.ticker} moved ${signed(move.change_percent)}% while the midpoint changed ${signed(odds.change_pp)}pp. ` : "There is no aligned underlying comparison. "}The book is two-sided, but the screen is quiet.`,
    nextCheck: "Revisit near expiry or after a larger underlying move.", risk: "Acting on the midpoint alone ignores spread and expiry risk.",
    quality: "thin", qualityLabel: "No active signal", evidenceNote };
}

export type JudgedResolutionEvidence = { summary: string; linkedCount: number };
const sidePrice = (price: number) => `${(price * 100).toFixed(1)}¢`;

/** A probability shown here is the market's own quote, never a Rarebird forecast. */
export function polymarketGuidance(market: PredictionMarket, sideIndex: number, stories: PredictionEvidence[], judged?: JudgedResolutionEvidence | null): InvestorGuidance {
  const outcome = market.outcomes[sideIndex] ?? market.outcomes[0];
  const hasEvidence = stories.length > 0;
  const base = { kind: "polymarket" as const, subject: market.question,
    quality: (judged ? judged.linkedCount ? "developing" : "thin" : hasEvidence ? "unverified" : "thin") as EvidenceQuality,
    qualityLabel: judged ? judged.linkedCount ? "Resolution-fit checked" : "No resolution match" : hasEvidence ? "Topics only · unverified" : "No matched headline",
    evidenceNote: outcome ? `Market-implied ${outcome.name} ${sidePrice(outcome.price)} · crowd price, not a forecast` : "Outcome price unavailable",
    method: "The cents price is the market's implied odds for its named outcome, not a Rarebird probability. Reports are accepted asset evidence and are not presumed to match the contract's resolution rule. Only the explicit manual check evaluates resolution fit." };
  if (judged?.linkedCount) return { ...base, verdict: "Evidence to weigh", tone: "watch",
    headline: `${judged.linkedCount} report${judged.linkedCount === 1 ? "" : "s"} linked to this resolution`,
    why: clean(judged.summary) || "The manual check linked at least one report to the contract's resolution rule.",
    nextCheck: "Compare the linked source with the rule, then judge whether the price already reflects it.", risk: "A linked report is not a certainty. The odds can move before you act." };
  if (judged) return { ...base, verdict: "No resolution fit", tone: "unclear",
    headline: "The checked reporting does not establish a resolution match",
    why: clean(judged.summary) || "The manual check linked no reporting to this contract's resolution rule.",
    nextCheck: "Wait for evidence that addresses the rule directly.", risk: "This is not a negative prediction; it means no link was established." };
  if (hasEvidence) return { ...base, verdict: "Evidence to verify", tone: "watch",
    headline: `${stories.length} topic-linked report${stories.length === 1 ? "" : "s"} need a rule check`,
    why: `Accepted reporting is linked to the underlying asset. Rarebird has not verified whether it concerns this contract's exact event and time window.`,
    nextCheck: "Read the source against the resolution rule before relying on it.", risk: "A relevant headline can still point the wrong way — or be unrelated to settlement." };
  return { ...base, verdict: "Price-only read", tone: "watch", headline: "No matched report — the crowd price is the only signal",
    why: "No accepted reporting matched this question in the saved feed. Missing coverage is not proof that nothing happened.",
    nextCheck: "Read the resolution rule and wait for a matched catalyst.", risk: "The market's cents are not a Rarebird forecast." };
}

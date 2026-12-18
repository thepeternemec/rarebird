import type { AttentionAssessment, AttentionAssessmentFeedResponse } from "@rarebird/contracts/attention-assessment";
import { assetGuidance, hyperliquidGuidance, polymarketGuidance, type EvidenceQuality, type InvestorGuidance } from "./investor-guidance";
import { homeAttentionEntries } from "./home-attention";
import { collectedPredictionEvidence, predictionCandidates, type PredictionEvidence, type PredictionMarket } from "./prediction-evidence";
import { dedupeEvidence, hyperliquidAt, hyperliquidWorkspaceHref, parseHyperliquidSnapshot, polymarketSelectionKey, venueEvidence } from "./market-workspace";
import { workspaceAssetHref } from "./workspace-links";

export type OpeningKind = "stock" | "crypto" | "hyperliquid" | "polymarket";

export type OpeningEvidence = {
  report_id: string;
  title: string;
  source: string;
  url: string;
  published_at: string;
  scores: { identity: number; relevance: number; novelty: number; materiality: number } | null;
  attention: { finding: string; what_changed: string; why_now: string } | null;
};

/** One normalized, serializable candidate for both the one-feed renderer and the opening endpoint. */
export type OpeningCandidate = {
  id: string;
  kind: OpeningKind;
  categoryLabel: string;
  subject: string;
  subjectName: string;
  title: string;
  marketValue: string;
  marketCaption: string;
  change: string | null;
  changeDirection: "up" | "down" | "flat" | null;
  guidance: InvestorGuidance;
  href: string;
  evidence: OpeningEvidence[];
  observedAt: string | null;
  expiresAt: string | null;
  positiveCase: string;
  jevModel: string | null;
  /** Internal selection hint only. Never presented as a probability. */
  priority: number;
};

export type OpeningFeed = {
  candidates: OpeningCandidate[];
  /** The full live index behind the six-card front page. Used only for user-driven search. */
  allCandidates: OpeningCandidate[];
  totalAvailable: number;
  availableKinds: OpeningKind[];
  generatedAt: string | null;
  validUntil: string | null;
  attentionAvailable: boolean;
  marketsAvailable: boolean;
  hyperliquidAvailable: boolean;
};

type OpeningMarketsInput = {
  generated_at?: string | null;
  markets?: PredictionMarket[];
  hyperliquid?: unknown;
};

const CATEGORY: Record<OpeningKind, string> = { stock: "Stock", crypto: "Crypto", hyperliquid: "Hyperliquid", polymarket: "Polymarket" };
const QUALITY_ORDER: Record<EvidenceQuality, number> = { clear: 4, developing: 3, unverified: 2, thin: 1 };
const number = (value: unknown): number | null => typeof value === "number" && Number.isFinite(value) ? value : null;
const signed = (value: number, digits = 2) => `${value > 0 ? "+" : ""}${value.toFixed(digits)}`;
const pctCents = (value: number) => `${(value * 100).toFixed(1)}¢`;
const between = (value: number) => `${Math.max(0, Math.round(value / 60_000))} min`;
const dir = (value: number | null): "up" | "down" | "flat" | null => value == null ? null : value > 0 ? "up" : value < 0 ? "down" : "flat";
const parse = (value: string) => Date.parse(value);
const validDate = (value: string | null | undefined) => !!value && Number.isFinite(parse(value));

function attentionEvidence(row: AttentionAssessment): OpeningEvidence[] {
  return row.news.slice(0, 4).map(report => ({
    report_id: report.report_id, title: report.title, source: report.source, url: report.url, published_at: report.published_at,
    scores: { identity: report.identity, relevance: report.relevance, novelty: report.novelty, materiality: report.materiality },
    attention: { finding: row.finding, what_changed: row.what_changed, why_now: row.why_now },
  }));
}

function predictionEvidence(rows: PredictionEvidence[]): OpeningEvidence[] {
  return rows.slice(0, 4).map(row => ({ report_id: row.report_id, title: row.title, source: row.source, url: row.url,
    published_at: row.published_at, scores: row.scores,
    attention: row.attention ? { finding: row.attention.finding, what_changed: row.attention.what_changed, why_now: row.attention.why_now } : null }));
}

function candidatePriority(guidance: InvestorGuidance, priority: number) {
  return QUALITY_ORDER[guidance.quality] * 100 + Math.max(0, Math.min(100, priority));
}

function addAssetCandidates(candidates: OpeningCandidate[], feed: AttentionAssessmentFeedResponse, asset: "equity" | "crypto", now: number) {
  for (const entry of homeAttentionEntries(feed, asset, now)) {
    const row = entry.assessment;
    if (!row) {
      const reportId = entry.id.split(":").slice(2).join(":");
      const discovery = feed.news_discoveries?.find(item => item.beat_id === entry.beat_id && item.asset === asset
        && item.report.report_id === reportId);
      if (!discovery || !validDate(discovery.expires_at) || !(parse(discovery.expires_at) > now)) continue;
      const report = discovery.report;
      const guidance: InvestorGuidance = {
        kind: asset === "crypto" ? "crypto" : "stock", subject: discovery.ticker, verdict: "Headline to verify", tone: "watch",
        headline: "Fresh reporting worth a closer look",
        why: `The newest accepted report is “${report.title.slice(0, 220)}”. Its identity, relevance and materiality scores pass Rarebird's evidence gates, but there is no combined attention assessment for this asset yet.`,
        nextCheck: "Read the original report and wait for a measured market response.",
        risk: "A relevant headline alone is not a forecast; the market may already reflect it.",
        quality: "unverified", qualityLabel: "Evidence only · unverified",
        evidenceNote: `${report.source} · accepted Jev report scores`,
        method: "This is a headline-only read built from accepted Jev report scores. It is not a combined attention assessment or an outcome probability.",
      };
      candidates.push({
        id: `asset:${discovery.beat_id}`, kind: guidance.kind as "stock" | "crypto", categoryLabel: CATEGORY[guidance.kind as OpeningKind],
        subject: discovery.ticker, subjectName: discovery.label, title: report.title, marketValue: "No measured move",
        marketCaption: "Headline-only · no price assessment", change: null, changeDirection: null, guidance,
        href: workspaceAssetHref(discovery.beat_id) + "#asset-window",
        evidence: [{ report_id: report.report_id, title: report.title, source: report.source, url: report.url, published_at: report.published_at,
          scores: { identity: report.identity, relevance: report.relevance, novelty: report.novelty, materiality: report.materiality },
          attention: null }],
        observedAt: discovery.known_at ?? report.published_at, expiresAt: discovery.expires_at,
        positiveCase: `${discovery.ticker} moving higher`, jevModel: report.model ?? null,
        priority: candidatePriority(guidance, discovery.priority),
      });
      continue;
    }
    if (row.asset !== asset) continue;
    const guidance = assetGuidance(row, now);
    if (!guidance) continue;
    const market = row.market, move = market?.return_percent ?? null;
    const window = market ? Math.max(0, parse(market.window_end) - parse(market.window_start)) : null;
    candidates.push({
      id: `asset:${row.beat_id}`, kind: guidance.kind as "stock" | "crypto", categoryLabel: CATEGORY[guidance.kind as OpeningKind],
      subject: row.ticker, subjectName: row.label, title: entry.report?.title || guidance.headline,
      marketValue: move == null ? "No measured move" : `${signed(move)}%`,
      marketCaption: window == null ? "Measured window unavailable" : `${between(window)} · measured move`,
      change: move == null ? null : `${signed(move)}%`, changeDirection: dir(move),
      guidance, href: workspaceAssetHref(row.beat_id) + "#asset-window", evidence: attentionEvidence(row),
      observedAt: market?.observed_at ?? row.evaluated_at, expiresAt: row.expires_at,
      positiveCase: `${row.ticker} moving higher`, jevModel: row.jev.model,
      priority: candidatePriority(guidance, row.discovery_priority ?? row.attention_score),
    });
  }
}

function addPolymarketCandidates(candidates: OpeningCandidate[], feed: AttentionAssessmentFeedResponse | null, markets: PredictionMarket[], now: number) {
  if (!feed || !markets.length) return;
  const evidence = collectedPredictionEvidence(feed, now);
  const rows = markets.map(market => {
    const stories = dedupeEvidence(predictionCandidates(market, evidence));
    return { market, stories };
  }).filter(row => row.stories.length > 0 && (row.market.end_date == null || parse(row.market.end_date) > now));
  rows.sort((a, b) => Math.max(...b.stories.map(story => story.priority ?? 0)) - Math.max(...a.stories.map(story => story.priority ?? 0))
    || (b.market.volume_24h ?? 0) - (a.market.volume_24h ?? 0));
  for (const { market, stories } of rows) {
    const outcome = market.outcomes[0];
    if (!outcome || !Number.isFinite(outcome.price)) continue;
    const guidance = polymarketGuidance(market, 0, stories);
    const move = market.price_change_1d == null ? null : market.price_change_1d * 100;
    const topPriority = Math.max(0, ...stories.map(story => story.priority ?? 0));
    candidates.push({
      id: `polymarket:${market.id}`, kind: "polymarket", categoryLabel: CATEGORY.polymarket,
      subject: outcome.name, subjectName: "First outcome", title: market.question,
      marketValue: pctCents(outcome.price), marketCaption: `${outcome.name} · market-implied odds`,
      change: move == null ? null : `${signed(move, 1)} pp`, changeDirection: dir(move),
      guidance, href: "/app/markets?" + new URLSearchParams({ contract: polymarketSelectionKey(market.id), side: "0" }).toString() + "#market-research",
      evidence: predictionEvidence(stories), observedAt: feed.generated_at, expiresAt: market.end_date ?? feed.valid_until,
      positiveCase: `the first outcome, ${outcome.name}, resolving true`, jevModel: stories[0]?.model ?? null,
      priority: candidatePriority(guidance, topPriority),
    });
  }
}

function addHyperliquidCandidates(candidates: OpeningCandidate[], feed: AttentionAssessmentFeedResponse | null, body: OpeningMarketsInput, now: number) {
  const snapshot = hyperliquidAt(parseHyperliquidSnapshot(body), now);
  if (!snapshot) return;
  const evidence = feed ? collectedPredictionEvidence(feed, now) : [];
  for (const contract of snapshot.contracts) {
    const guidance = hyperliquidGuidance(contract);
    const evidenceRows = venueEvidence(contract, evidence);
    const odds = contract.signals.odds_moved;
    const quote = contract.quote;
    const priority = contract.signals.worth_reviewing.active ? 90 : contract.signals.near_threshold.active ? 72
      : Math.abs(odds?.change_pp ?? 0) >= 2 ? 62 : 40;
    candidates.push({
      id: `hyperliquid:${contract.id}`, kind: "hyperliquid", categoryLabel: CATEGORY.hyperliquid,
      subject: `${contract.ticker} · ${contract.side_label}`, subjectName: "Hyperliquid contract", title: contract.question,
      marketValue: quote ? `${quote.midpoint_cents.toFixed(1)}¢` : "No valid book", marketCaption: quote ? `${contract.side_label} midpoint · saved book` : "Two-sided quote unavailable",
      change: odds ? `${signed(odds.change_pp)} pp` : null, changeDirection: odds ? dir(odds.change_pp) : null,
      guidance, href: hyperliquidWorkspaceHref(contract), evidence: predictionEvidence(evidenceRows),
      observedAt: contract.book_observed_at ?? contract.observed_at, expiresAt: contract.expiry,
      positiveCase: `${contract.ticker} perp mark settling above $${contract.threshold} (${contract.side_label})`, jevModel: evidenceRows[0]?.model ?? null,
      priority: candidatePriority(guidance, priority),
    });
  }
}

/**
 * One reading order across all four markets. The order is an editorial
 * research order: evidence quality first, then the saved signal's own priority.
 * It is not a probability or a claim that different market scales are commensurate.
 */
export function buildOpeningFeed(feed: AttentionAssessmentFeedResponse | null, marketBody: unknown, now: number): OpeningFeed {
  const markets = marketBody && typeof marketBody === "object" ? marketBody as OpeningMarketsInput : {};
  const all: OpeningCandidate[] = [];
  const attentionAvailable = !!feed && feed.status !== "unavailable" && feed.status !== "empty" && validDate(feed.valid_until) && parse(feed.valid_until) > now
    && validDate(feed.generated_at) && parse(feed.generated_at) <= now;
  if (attentionAvailable) {
    addAssetCandidates(all, feed!, "equity", now);
    addAssetCandidates(all, feed!, "crypto", now);
  }
  const marketsAvailable = Array.isArray(markets.markets) && markets.markets.length > 0;
  if (attentionAvailable && marketsAvailable) addPolymarketCandidates(all, feed!, markets.markets!, now);
  const hyperAvailable = !!hyperliquidAt(parseHyperliquidSnapshot(marketBody), now)?.contracts.length;
  if (hyperAvailable) addHyperliquidCandidates(all, attentionAvailable ? feed : null, markets, now);
  const kinds: OpeningKind[] = ["stock", "crypto", "polymarket", "hyperliquid"];
  const grouped = new Map<OpeningKind, OpeningCandidate[]>(kinds.map(kind => [kind, []]));
  for (const candidate of all) grouped.get(candidate.kind)!.push(candidate);
  for (const rows of grouped.values()) rows.sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
  const order = kinds.filter(kind => grouped.get(kind)!.length).sort((a, b) => grouped.get(b)![0]!.priority - grouped.get(a)![0]!.priority);
  const selected: OpeningCandidate[] = [];
  while (selected.length < 6 && order.some(kind => grouped.get(kind)!.length)) {
    for (const kind of order) {
      const row = grouped.get(kind)!.shift();
      if (row) selected.push(row);
      if (selected.length === 6) break;
    }
  }
  return { candidates: selected, allCandidates: [...all].sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id)),
    totalAvailable: all.length, availableKinds: order,
    generatedAt: feed?.generated_at ?? markets.generated_at ?? null,
    validUntil: attentionAvailable ? feed!.valid_until : null,
    attentionAvailable, marketsAvailable, hyperliquidAvailable: hyperAvailable };
}

export function openingCandidateById(feed: OpeningFeed, id: string) {
  return (feed.allCandidates ?? feed.candidates).find(candidate => candidate.id === id);
}

const SEARCH_STOP = new Set((
  "a an the and or of to in on at for from by with is are was were be been being this that these those it its as if then than so very " +
  "can could should would will just do does did have has had i my me our your you we they he she them what which who when where why how " +
  "about into over under again further once here there all any both each few more most other some such no nor not only own same too " +
  "right one good bad buy sell price prediction predict the a stock stocks crypto market markets please tell show find go"
).split(/\s+/));
const normalizeSearch = (value: string) => value.normalize("NFKD").toLowerCase().replace(/[$€£]/g, "").replace(/,/g, "")
  .replace(/[^a-z0-9]+/g, " ").trim();

/** A transparent keyword retrieval over the live candidates; it never asks a model to guess intent. */
export function searchOpeningCandidates(candidates: OpeningCandidate[], query: string, limit = 6): OpeningCandidate[] {
  const withoutUrls = query.slice(0, 240).replace(/https?:\/\/\S+/gi, raw => {
    try { const url = new URL(raw); return decodeURIComponent(url.pathname).replace(/[-_/]+/g, " "); } catch { return ""; }
  });
  const entire = normalizeSearch(withoutUrls);
  const tokens = [...new Set(entire.split(" ").filter(token => token.length > 1 && !SEARCH_STOP.has(token)))];
  if (!tokens.length) return [];
  const scored: { candidate: OpeningCandidate; score: number }[] = [];
  for (const candidate of candidates) {
    const primary = normalizeSearch([candidate.subject, candidate.subjectName, candidate.title, candidate.positiveCase,
      candidate.categoryLabel, candidate.kind].join(" "));
    const secondary = normalizeSearch(candidate.evidence.map(row => row.title).join(" "));
    let score = entire.length > 1 && primary.includes(entire) ? 20 : 0;
    for (const token of tokens) {
      if (primary.includes(token)) score += token.length >= 4 ? 4 : 2;
      else if (secondary.includes(token)) score += 1;
    }
    if (normalizeSearch(candidate.subject).split(" ").includes(entire)) score += 8;
    if (score > 0) scored.push({ candidate, score });
  }
  return scored.sort((a, b) => b.score - a.score || b.candidate.priority - a.candidate.priority || a.candidate.id.localeCompare(b.candidate.id))
    .slice(0, limit).map(row => row.candidate);
}

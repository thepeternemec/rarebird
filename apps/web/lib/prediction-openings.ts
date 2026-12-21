import type { OpeningSubject, HyperliquidWorkspaceSnapshot } from "@rarebird/api";
import { openPolymarketMarkets, POLYMARKET_SNAPSHOT_MS } from "./home-polymarket";
import { developmentScope, type Development, type AttentionAssessmentFeedResponse } from "@rarebird/contracts/attention-assessment";
import { signed, assetGuidance, hyperliquidGuidance, polymarketGuidance, type EvidenceQuality, type InvestorGuidance } from "./investor-guidance";
import { developmentPriority, homeAttentionEntries } from "./home-attention";
import { collectedPredictionEvidence, predictionCandidates, type PredictionEvidence, type PredictionMarket } from "./prediction-evidence";
import { dedupeEvidence, hyperliquidAt, hyperliquidWorkspaceHref, parseHyperliquidSnapshot, polymarketSelectionKey, venueEvidence } from "./market-workspace";
import { workspaceAssetHref } from "./workspace-links";

export type OpeningKind = OpeningSubject["kind"];
export type OpeningEvidence = OpeningSubject["evidence"][number];

/** The feed and server opening share the same bounded, serializable facts. */
export type OpeningCandidate = OpeningSubject & {
  categoryLabel: string;
  /** Only a complete, current assessment can supply a combined attention score. */
  assessment?: { score: number; why: string; source?: string; url?: string };
  development?: Development;
  changeDirection: "up" | "down" | "flat" | null;
  guidance: InvestorGuidance;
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
  polymarket?: { status?: string; generated_at?: string };
};

const CATEGORY: Record<OpeningKind, string> = { stock: "Stock", crypto: "Crypto", hyperliquid: "Hyperliquid", polymarket: "Polymarket" };
const QUALITY_ORDER: Record<EvidenceQuality, number> = { clear: 4, developing: 3, unverified: 2, thin: 1 };
const pctCents = (value: number) => `${(value * 100).toFixed(1)}¢`;
const between = (value: number) => `${Math.max(0, Math.round(value / 60_000))} min`;
function dir(value: number | null, digits = 2) {
  if (value === null) return null;
  const rounded = Number(signed(value, digits));
  return rounded > 0 ? "up" : rounded < 0 ? "down" : "flat";
}
const parse = (value: string) => Date.parse(value);
const validDate = (value: string | null | undefined) => !!value && Number.isFinite(parse(value));

function earliest(...dates: (string | null | undefined)[]): string {
  return new Date(Math.min(...dates.filter((date): date is string => validDate(date)).map(parse))).toISOString();
}

function predictionEvidence(rows: PredictionEvidence[], includeAssetContext = false): OpeningEvidence[] {
  return rows.slice(0, 3).map(row => ({ report_id: row.report_id, title: row.title, source: row.source, url: row.url,
    published_at: row.published_at, scores: row.scores,
    attention: includeAssetContext && row.attention ? { finding: row.attention.finding, what_changed: row.attention.what_changed, why_now: row.attention.why_now } : null }));
}

function candidatePriority(guidance: InvestorGuidance, priority: number) {
  return QUALITY_ORDER[guidance.quality] * 100 + Math.max(0, Math.min(100, priority));
}

function addAssetCandidates(candidates: OpeningCandidate[], feed: AttentionAssessmentFeedResponse, evidence: PredictionEvidence[], asset: "equity" | "crypto", now: number) {
  for (const entry of homeAttentionEntries(feed, asset, now, 50)) {
    const row = entry.assessment;
    const accepted = evidence.filter(item => item.beat_id === entry.beat_id && item.asset === asset);
    if (!row) {
      const discovery = entry.discovery;
      if (!discovery) continue;
      const report = accepted.find(item => item.report_id === discovery.report.report_id);
      if (!report) continue;
      const guidance: InvestorGuidance = {
        kind: asset === "crypto" ? "crypto" : "stock", subject: discovery.ticker, verdict: "Headline to verify", tone: "watch",
        headline: "Fresh reporting worth a closer look",
        why: entry.development?.pairing
          ? "The report passed the evidence checks. Saved price and odds samples bracket its publication."
          : entry.development?.price_watch
          ? "Hyperliquid one-minute closes stayed within a 0.5% range around publication. There are too few comparable odds samples to check the market reaction."
          : entry.development?.sample_watch
          ? "Prices sampled before and after the report varied by less than 0.5%. Moves between samples may be missed. Odds remain unverified."
          : `The newest accepted report is “${report.title.slice(0, 220)}”. Its identity, relevance and materiality scores pass Rarebird's evidence gates, but there is no combined attention assessment for this asset yet.`,
        nextCheck: "Read the original report and wait for a measured market response.",
        risk: "A relevant headline alone is not a forecast; the market may already reflect it.",
        quality: "unverified", qualityLabel: "Evidence only · unverified",
        evidenceNote: `${report.source} · accepted Jev report scores`,
        method: "Jev scores the report. Rarebird checks available price and odds samples separately. Neither provides an outcome probability.",
      };
      candidates.push({
        id: `asset:${discovery.beat_id}`, kind: guidance.kind as "stock" | "crypto", categoryLabel: CATEGORY[guidance.kind as OpeningKind],
        subject: discovery.ticker, subjectName: discovery.label, title: report.title,
        marketValue: entry.development?.pairing ? "Price + odds" : entry.development?.price_watch || entry.development?.sample_watch ? "Price watch" : "Headline only",
        marketCaption: entry.development?.pairing ? "Sampled around publication" : entry.development?.price_watch ? "One-minute closes · Odds unverified"
          : entry.development?.sample_watch ? "Sampled prices · Odds unverified" : "No price assessment",
        change: null, changeDirection: null, guidance,
        href: workspaceAssetHref(discovery.beat_id) + "#asset-window",
        evidence: predictionEvidence([report]),
        development: entry.development,
        observedAt: discovery.known_at ?? report.published_at, expiresAt: earliest(report.expires_at, entry.development?.valid_until),
        positiveCase: `${discovery.ticker} moving higher`, jevModel: report.model ?? null,
        priority: candidatePriority(guidance, discovery.priority),
      });
      continue;
    }
    // A feed row can outlive a quote, or carry a report superseded by a newer judgment.
    // Apply the same exact-identity, score, deadline and duplicate checks as the market desk.
    const byId = new Map(accepted.map(report => [report.report_id, report]));
    const stories = row.lead_report_id === null ? [] : dedupeEvidence(row.news
      .map(report => byId.get(report.report_id))
      .filter((report): report is PredictionEvidence => !!report)
      .sort((a, b) => Number(b.report_id === row.lead_report_id) - Number(a.report_id === row.lead_report_id)));
    const market = entry.market, move = market?.return_percent ?? null;
    if (!market && !stories.length) continue;
    const news = row.news.filter(item => stories.some(report => report.report_id === item.report_id));
    const missingContext = news.length !== row.news.length || (!!row.market && !market)
      || (row.lead_report_id != null && !stories.some(report => report.report_id === row.lead_report_id));
    const guidance = assetGuidance({ ...row, market, news }, now);
    if (!guidance) continue;
    if (missingContext) {
      // The saved prose may refer to a removed source. Do not feed it back to Jev.
      guidance.verdict = "Check the evidence";
      guidance.tone = "watch";
      guidance.headline = stories[0]?.title ?? `${row.ticker} market activity`;
      guidance.why = guidance.evidenceNote;
      guidance.nextCheck = "Check for an updated price and supporting reporting.";
      guidance.risk = "Some inputs to the earlier assessment are no longer available.";
    }
    const development = stories[0] && stories[0].report_id === entry.development?.report_id ? entry.development : undefined;
    const window = market ? Math.max(0, parse(market.window_end) - parse(market.window_start)) : null;
    candidates.push({
      id: `asset:${row.beat_id}`, kind: guidance.kind as "stock" | "crypto", categoryLabel: CATEGORY[guidance.kind as OpeningKind],
      subject: row.ticker, subjectName: row.label, title: stories[0]?.title ?? guidance.headline,
      marketValue: move == null ? "No measured move" : `${signed(move)}%`,
      marketCaption: window == null ? "Measured window unavailable" : `${between(window)} · measured move`,
      change: move == null ? null : `${signed(move)}%`, changeDirection: dir(move),
      guidance, href: workspaceAssetHref(row.beat_id) + "#asset-window", evidence: predictionEvidence(stories, !missingContext),
      assessment: missingContext ? undefined : {
        score: row.attention_score, why: row.why_now, source: market?.source, url: market?.source_url,
      },
      development, observedAt: market?.observed_at ?? row.evaluated_at, expiresAt: earliest(development?.valid_until, feed.valid_until, row.expires_at, market?.expires_at, ...stories.map(story => story.expires_at)),
      positiveCase: `${row.ticker} moving higher`, jevModel: row.jev.model,
      priority: candidatePriority(guidance, row.discovery_priority ?? row.attention_score),
    });
  }
}

function addPolymarketCandidates(candidates: OpeningCandidate[], evidence: PredictionEvidence[], markets: PredictionMarket[], observedAt: string) {
  const quoteExpiry = new Date(parse(observedAt) + POLYMARKET_SNAPSHOT_MS).toISOString();
  for (const market of markets) {
    const stories = dedupeEvidence(predictionCandidates(market, evidence)).slice(0, 3);
    if (!stories.length) continue;
    const outcome = market.outcomes[0];
    if (!outcome || !Number.isFinite(outcome.price)) continue;
    const guidance = polymarketGuidance(market, 0, stories);
    const move = market.price_change_1d == null ? null : market.price_change_1d * 100;
    const topPriority = Math.max(0, ...stories.map(story => story.priority ?? 0));
    candidates.push({
      id: `polymarket:${market.id}`, kind: "polymarket", categoryLabel: CATEGORY.polymarket,
      subject: outcome.name, subjectName: "First outcome", title: market.question,
      marketValue: pctCents(outcome.price), marketCaption: `${outcome.name} · market-implied odds`,
      change: move == null ? null : `${signed(move, 1)} pp`, changeDirection: dir(move, 1),
      guidance, href: "/app/markets?" + new URLSearchParams({ contract: polymarketSelectionKey(market.id), side: "0" }).toString() + "#market-research",
      evidence: predictionEvidence(stories), observedAt,
      resolution: {
        rules: typeof market.description === "string" ? market.description.slice(0, 1200) : null,
        source: typeof market.resolution_source === "string" ? market.resolution_source.slice(0, 300) : null,
        endsAt: market.end_date, truncated: (market.description?.length ?? 0) > 1200,
      },
      expiresAt: earliest(quoteExpiry, market.end_date, ...stories.map(story => story.expires_at)),
      positiveCase: `the first outcome, ${outcome.name}, resolving true`, jevModel: stories[0]?.model ?? null,
      priority: candidatePriority(guidance, topPriority),
    });
  }
}

function addHyperliquidCandidates(candidates: OpeningCandidate[], evidence: PredictionEvidence[], snapshot: HyperliquidWorkspaceSnapshot) {
  for (const contract of snapshot.contracts) {
    const guidance = hyperliquidGuidance(contract);
    const rule = contract.rule;
    const reference = rule.settlement_kind === "twap"
      ? `${rule.averaging_seconds}-second TWAP of ${rule.settlement_reference}`
      : rule.settlement_reference;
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
      observedAt: contract.book_observed_at ?? contract.observed_at, expiresAt: earliest(snapshot.valid_until, contract.valid_until, contract.expiry, ...evidenceRows.map(story => story.expires_at)),
      positiveCase: `${contract.side_label} if ${reference} is ${rule.comparison} $${contract.threshold} at ${contract.expiry}`, jevModel: evidenceRows[0]?.model ?? null,
      priority: candidatePriority(guidance, priority),
    });
  }
}

/**
 * One reading order across all four markets. The order is an editorial
 * research order. Recent developments lead, then evidence quality and saved priority.
 * It is not a probability or a claim that different market scales are commensurate.
 */
export function buildOpeningFeed(feed: AttentionAssessmentFeedResponse | null, marketBody: unknown, now: number): OpeningFeed {
  const markets = marketBody && typeof marketBody === "object" ? marketBody as OpeningMarketsInput : {};
  const all: OpeningCandidate[] = [];
  const attentionAvailable = !!feed && feed.status !== "unavailable" && feed.status !== "empty" && validDate(feed.valid_until) && parse(feed.valid_until) > now
    && validDate(feed.generated_at) && parse(feed.generated_at) <= now;
  const evidence = attentionAvailable ? collectedPredictionEvidence(feed, now) : [];
  if (attentionAvailable && feed) {
    addAssetCandidates(all, feed, evidence, "equity", now);
    addAssetCandidates(all, feed, evidence, "crypto", now);
  }
  const timestamp = markets.polymarket?.generated_at ?? markets.generated_at ?? "";
  const age = now - parse(timestamp);
  const open = Array.isArray(markets.markets) && markets.polymarket?.status !== "unavailable"
    && age >= 0 && age < POLYMARKET_SNAPSHOT_MS ? openPolymarketMarkets(markets.markets, now) : [];
  if (evidence.length && open.length) addPolymarketCandidates(all, evidence, open, timestamp);
  const hyper = hyperliquidAt(parseHyperliquidSnapshot(marketBody), now);
  if (hyper) {
    const contracts = hyper.contracts.filter(row => parse(row.observed_at) <= now
      && (!row.quote || parse(row.book_observed_at) <= now) && !!row.rule?.settlement_reference);
    addHyperliquidCandidates(all, evidence, { ...hyper, contracts });
  }
  const kinds: OpeningKind[] = ["stock", "crypto", "polymarket", "hyperliquid"];
  for (const candidate of all) {
    const d = candidate.development;
    if (!d) continue;
    // Rebuild at the earlier deadline. An asset may switch to a different
    // lead, so its open brief and any cached reading must expire too.
    if (d.pairing) candidate.expiresAt = earliest(candidate.expiresAt, d.pairing.valid_until);
    if (d.price_watch) candidate.expiresAt = earliest(candidate.expiresAt, d.price_watch.valid_until);
    if (d.sample_watch) candidate.expiresAt = earliest(candidate.expiresAt, d.sample_watch.valid_until);
    candidate.guidance.nextCheck = d.next_check;
    if (d.phase !== "moving") {
      candidate.guidance.verdict = d.phase === "follow_up" ? "New development" : "Developing";
      candidate.guidance.headline = d.phase === "follow_up" ? "New details on an earlier report" : "Fresh reporting to verify";
    }
  }
  const byPriority = (a: OpeningCandidate, b: OpeningCandidate) =>
    developmentPriority(b.development) - developmentPriority(a.development) || b.priority - a.priority || a.id.localeCompare(b.id);
  all.sort(byPriority);
  const grouped = new Map<OpeningKind, OpeningCandidate[]>(kinds.map(kind => [kind, []]));
  for (const candidate of all) grouped.get(candidate.kind)!.push(candidate);
  const order = kinds.filter(kind => grouped.get(kind)!.length).sort((a, b) => byPriority(grouped.get(a)![0]!, grouped.get(b)![0]!));
  const selected: OpeningCandidate[] = [];
  while (selected.length < 6 && order.some(kind => grouped.get(kind)!.length)) {
    for (const kind of order) {
      const row = grouped.get(kind)!.shift();
      if (row) selected.push(row);
      if (selected.length === 6) break;
    }
  }
  // Keep all four markets represented while putting the most recent developments at the top.
  selected.sort((a, b) => developmentPriority(b.development) - developmentPriority(a.development));
  return { candidates: selected, allCandidates: all,
    totalAvailable: all.length, availableKinds: order,
    generatedAt: feed?.generated_at ?? markets.generated_at ?? null,
    validUntil: all.length ? earliest(...all.map(row => row.expiresAt)) : null,
    attentionAvailable, marketsAvailable: open.length > 0, hyperliquidAvailable: order.includes("hyperliquid") };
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
  const scope = developmentScope(query);
  if (scope) return candidates.filter(candidate => developmentPriority(candidate.development) > 0
    && (scope === "all" || candidate.kind === (scope === "crypto" ? "crypto" : "stock"))).slice(0, limit);
  const withoutUrls = query.slice(0, 240).replace(/https?:\/\/\S+/gi, raw => {
    try { const url = new URL(raw); return decodeURIComponent(url.pathname).replace(/[-_/]+/g, " "); } catch { return ""; }
  });
  const entire = normalizeSearch(withoutUrls);
  // A one-letter ticker is a valid shortcut, but never a substring search.
  if (/^[a-z]$/.test(entire)) return candidates.filter(candidate =>
    (candidate.kind === "stock" || candidate.kind === "crypto") && normalizeSearch(candidate.subject) === entire
  ).slice(0, limit);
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

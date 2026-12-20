import type { Development, AttentionNewsDiscovery, AttentionAssessment, AttentionAssessmentFeedResponse, AttentionMarketObservation } from "@rarebird/contracts/attention-assessment";

export type HomeAttentionEntry = {
  id: string;
  beat_id: string;
  ticker: string;
  label: string;
  asset: "equity" | "crypto";
  assessment: AttentionAssessment | null;
  discovery?: AttentionNewsDiscovery;
  development?: Development;
  report: { title: string; url: string; source: string; published_at: string } | null;
  market: AttentionMarketObservation | null;
};

const EVIDENCE_WINDOW_MS = 12 * 60 * 60 * 1000;
const recap = /\b(?:recap|roundup|round-up|weekly wrap|price prediction|after (?:a |an )?[\d.]+%|(?:jumps?|rall(?:y|ies)|surges?|plunges?|drops?|gains?|falls?|slid(?:e|es)|rose|fell|rises?|soars?|sinks?) (?:over |nearly |by )?[\d.]+%|[\d.]+% (?:weekly |daily )?(?:slide|gain|loss|jump)|wipes? out)(?!\w)/i;
export const isPriceRecap = (title: string) => recap.test(title);
// Order already accepted reports by publication. This does not confer a
// development label, which requires a separate saved qualification.
export function freshHeadline(title: string, publishedAt: string, scores: { novelty: number; materiality: number }, now: number) {
  const age = now - Date.parse(publishedAt);
  return age >= 0 && age < 3600_000 && scores.novelty >= .7 && scores.novelty <= 1
    && scores.materiality >= .55 && scores.materiality <= 1 && !isPriceRecap(title);
}
const atOrBefore = (value: string, now: number) => Number.isFinite(Date.parse(value)) && Date.parse(value) <= now;
const unexpired = (value: string, now: number) => Number.isFinite(Date.parse(value)) && Date.parse(value) > now;
const optionalPast = (value: string | null | undefined, now: number) => value == null || atOrBefore(value, now);

function safeUrl(value: string): boolean {
  if (!value || value.trim() !== value || /[\u0000-\u001f\u007f]/.test(value)) return false;
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && !!url.hostname && !url.username && !url.password;
  } catch { return false; }
}

type Report = NonNullable<HomeAttentionEntry["report"]> & { known_at?: string | null; scored_at?: string };
function currentReport(report: Report, now: number): boolean {
  const published = Date.parse(report.published_at);
  return safeUrl(report.url) && Number.isFinite(published) && published <= now && published > now - EVIDENCE_WINDOW_MS
    && optionalPast(report.known_at, now) && optionalPast(report.scored_at, now);
}
function scoredReport(report: { identity: number; relevance: number; materiality: number }): boolean {
  return Number.isFinite(report.identity) && report.identity >= .90 && report.identity <= 1
    && Number.isFinite(report.relevance) && report.relevance >= .65 && report.relevance <= 1
    && Number.isFinite(report.materiality) && report.materiality >= .40 && report.materiality <= 1;
}
const reportFields = (report: Report): HomeAttentionEntry["report"] => ({
  title: report.title, url: report.url, source: report.source, published_at: report.published_at,
});

function assessmentReport(row: AttentionAssessment, now: number): HomeAttentionEntry["report"] {
  // Null is an intentional no-news judgment, not permission to pick a nearby headline.
  if (row.lead_report_id === null) return null;
  const lead = row.lead_report_id === undefined ? row.news[0] : row.news.find(report => report.report_id === row.lead_report_id);
  if (lead && currentReport(lead, now) && scoredReport(lead)) return reportFields(lead);
  const emerging = row.emerging;
  const report = emerging?.context.report;
  // Emerging evidence has a separate saved qualification, not the scored-news scale.
  // Never use it to rescue a rejected scored lead or to replace a different lead.
  if (!lead && emerging?.qualifies === true && report && report.report_id === emerging.report_id
    && (row.lead_report_id === undefined || row.lead_report_id === report.report_id)
    && currentReport(report, now)) return reportFields(report);
  return null;
}

function currentMarket(market: AttentionMarketObservation | null, now: number): AttentionMarketObservation | null {
  if (!market || !safeUrl(market.source_url) || !unexpired(market.expires_at, now)
    || !atOrBefore(market.observed_at, now) || !atOrBefore(market.window_start, now)
    || !atOrBefore(market.window_end, now) || !atOrBefore(market.known_at, now)
    || Date.parse(market.window_start) > Date.parse(market.window_end)) return null;
  return market;
}

type Timing = { report_id: string; published_at: string };
const minute = 60_000;
function validCloses(prices: NonNullable<Development["price_watch"]>["minute_prices"], published: number, now: number) {
  if (!prices || prices.source !== "hyperliquid_perp" || !Number.isInteger(prices.count)
    || prices.count < 2 || prices.count > 61 || !Number.isFinite(prices.range_percent)
    || prices.range_percent < 0 || prices.range_percent >= .5) return false;
  const from = Date.parse(prices.from), through = Date.parse(prices.through);
  return from === Math.floor(published / minute) * minute && through === from + (prices.count - 1) * minute
    && through >= published + minute && through <= now && now - through < 12 * minute;
}

export function currentPriceWatch(d: Development | undefined, report: Timing | undefined, now: number) {
  const watch = d?.price_watch;
  if (!d || d.pairing || !watch || !report || d.phase === "moving" || d.report_id !== report.report_id
    || d.published_at !== report.published_at || !unexpired(d.valid_until, now) || !unexpired(watch.valid_until, now)
    || !validCloses(watch.minute_prices, Date.parse(report.published_at), now)
    || Date.parse(watch.valid_until) > Math.min(Date.parse(d.valid_until), Date.parse(watch.minute_prices.through) + 12 * minute)) return;
  return watch;
}

export function currentSampleWatch(d: Development | undefined, report: Timing | undefined, now: number,
  asset: "crypto" | "equity", beat: string) {
  const sample = d?.sample_watch;
  if (!sample || !report || d.pairing || d.price_watch || d.phase === "moving" || sample.beat_id !== beat
    || d.report_id !== report.report_id || d.published_at !== report.published_at
    || (asset === "crypto" ? sample.source !== "coingecko" : !["alpaca_iex","alpaca_sip"].includes(sample.source))
    || !(sample.range_percent >= 0 && sample.range_percent < .5) || !Number.isFinite(sample.range_percent)
    || !unexpired(sample.valid_until, now) || !Array.isArray(sample.observations)) return;
  const times = sample.observations.map(s => Date.parse(s)), published = Date.parse(report.published_at);
  const last = times.at(-1)!;
  if (times.length >= 2 && times.length <= 8 && times[0]! < published && times[1]! > published
    && times.every((t, i) => !i || (t > times[i-1]! && t - times[i-1]! <= 12 * minute))
    && last >= published + minute && last <= now
    && Date.parse(sample.valid_until) <= Math.min(Date.parse(d.valid_until), published + 60 * minute, last + 12 * minute)) return sample;
}

export function currentPairing(d: Development | undefined, report: Timing | undefined, now: number) {
  const pair = d?.pairing;
  if (!pair || !d || !report || d.phase === "moving" || d.report_id !== report.report_id || d.published_at !== report.published_at
    || !unexpired(d.valid_until, now) || !unexpired(pair.valid_until, now) || !atOrBefore(pair.observed_at, now)
    || !(Date.parse(pair.observed_at) > Date.parse(d.published_at))
    || !Array.isArray(pair.venues) || !pair.venues.length || pair.venues.some(v => v !== "polymarket" && v !== "hyperliquid")) return;
  // A minute check belongs to this exact report. Never fall back to a
  // generic quiet pair if its advertised minute window is inconsistent.
  const prices = pair.minute_prices;
  const published = Date.parse(report.published_at);
  if (prices !== undefined && (!validCloses(prices, published, now) || Date.parse(pair.observed_at) < published + minute)) return;
  return pair;
}

function currentDevelopment(d: Development | undefined, report: AttentionAssessment["news"][number] | AttentionNewsDiscovery["report"] | undefined,
  now: number, asset: "crypto" | "equity", beat: string, allowWatch: boolean): Development | undefined {
  if (!d || !report || report.report_id !== d.report_id || report.published_at !== d.published_at
    || !unexpired(d.valid_until, now) || !(Date.parse(d.valid_until) <= Date.parse(d.published_at) + 3600_000)
    || !((report.novelty ?? 0) >= .7 && report.materiality >= .55)) return;
  if (!d.pairing && !d.price_watch && !d.sample_watch) return d;
  const { pairing, price_watch, sample_watch, ...development } = d;
  if (allowWatch && freshHeadline(report.title, report.published_at, report, now)) {
    if (asset === "crypto" && currentPairing(d, report, now)) return { ...development, pairing };
    if (asset === "crypto" && currentPriceWatch(d, report, now)) return { ...development, price_watch };
    if (currentSampleWatch(d, report, now, asset, beat)) return { ...development, sample_watch };
  }
  return development;
}

export function developmentPriority(d: Development | undefined) {
  return d && d.phase !== "moving" ? (d.pairing ? 300 : d.price_watch || d.sample_watch ? 200 : 100) + d.priority : 0;
}

/** Compare the same development measure across both lists before applying the display limit. */
export function homeAttentionEntries(data: AttentionAssessmentFeedResponse | null, asset: "equity" | "crypto", now: number, limit = 4): HomeAttentionEntry[] {
  if (!data || data.status === "unavailable" || !Number.isFinite(now)
    || !atOrBefore(data.generated_at, now) || !unexpired(data.valid_until, now)) return [];
  const entries: HomeAttentionEntry[] = [];
  const seen = new Set<string>();
  const fresh = new Map<AttentionNewsDiscovery, number>();
  for (const row of data.ranking) {
    if (row.asset !== asset || !atOrBefore(row.created_at, now)
      || !atOrBefore(row.evaluated_at, now) || !unexpired(row.expires_at, now)) continue;
    const report = assessmentReport(row, now);
    const lead = row.lead_report_id === undefined ? row.news[0] : row.news.find(n => n.report_id === row.lead_report_id);
    entries.push({ id: row.id, beat_id: row.beat_id, ticker: row.ticker, label: row.label, asset,
      assessment: row, report, market: currentMarket(row.market, now),
      development: report ? currentDevelopment(row.development, lead, now, asset, row.beat_id, row.finding !== "conflicting_evidence") : undefined });
  }
  for (const row of data.news_discoveries ?? []) {
    if (row.asset !== asset || !unexpired(row.expires_at, now)
      || !optionalPast(row.known_at, now) || !currentReport(row.report, now) || !scoredReport(row.report)) continue;
    const existing = entries.find(entry => entry.beat_id === row.beat_id);
    const assessment = existing?.assessment;
    const published = Date.parse(row.report.published_at);
    // A snapshot can reassess old news after the new report was published.
    // A qualified pair can also be a secondary report. Keep it independent
    // of the other lead's assessment, market move and commentary.
    if (existing && existing.ticker !== row.ticker) continue;
    const development = currentDevelopment(row.development, row.report, now, asset, row.beat_id, assessment?.finding !== "conflicting_evidence");
    const lead = assessment?.lead_report_id === undefined ? assessment?.news[0]?.report_id : assessment.lead_report_id;
    const independentWindow = (development?.pairing || development?.price_watch || development?.sample_watch) && lead !== row.report.report_id;
    if (assessment && !independentWindow && (published <= Date.parse(existing?.report?.published_at ?? assessment.evaluated_at)
      || assessment.news.some(report => report.report_id === row.report.report_id))) continue;
    const current = row.development?.phase !== "moving" && freshHeadline(row.report.title, row.report.published_at, row.report, now);
    if (current) fresh.set(row, published);
    entries.push({ id: `news:${row.beat_id}:${row.report.report_id}`, beat_id: row.beat_id, ticker: row.ticker,
      label: row.label, asset, assessment: null, discovery: row, report: reportFields(row.report), market: null,
      development });
  }
  const freshAt = (entry: HomeAttentionEntry) => entry.discovery ? fresh.get(entry.discovery) ?? 0 : 0;
  return entries.sort((a, b) => developmentPriority(b.development) - developmentPriority(a.development) || freshAt(b) - freshAt(a))
    .filter(entry => {
      if (seen.has(entry.beat_id)) return false;
      seen.add(entry.beat_id);
      return true;
    }).slice(0, limit);
}

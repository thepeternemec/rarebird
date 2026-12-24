import { targetForKalshi, targetForPolymarket, targetRuleNote, isTargetEvent, targetIds } from "@rarebird/api";
import { createHash } from "node:crypto";
import { pairedOdds } from "./paired-odds";
import type { KalshiMarket, PredictionMarket } from "./prediction-evidence";

const clean = (s: string) => s.replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();
const fingerprint = (s: string) => createHash("sha256").update(clean(s)).digest("hex");
const monthNames = "January February March April May June July August September October November December".split(" ");
const decisionNote = "Same Fed meeting and rate outcome. Polymarket rounds intermediate changes and can wait until the next meeting for a statement. Kalshi treats a canceled meeting as no change. Trading deadlines also differ.";

// Pin the full reviewed rule templates, not just a few shared keywords. Any edit
// (including a new fallback, benchmark or exception) requires review before reuse.
const polyDecision = "63e378e04a4dd91a364d86fd47a737ea8b0c1adfbe842dc5f5b3f4cf6e6f4473";
const kalshiDecisions = new Set([
  "4a637f6998049e3206afe3d9228093d44dbbfbdbad0f100cbda8aeb031ab84a1",
  "989744da71e01f676cdb944de9e54025443f1494a1591d92779aa214094c4fd5",
]);

function polyFed(m: PredictionMarket) {
  const match = /^Will (?:the Fed (increase|decrease) interest rates by 25 bps|there be no change in Fed interest rates) after the ([A-Za-z]+) (20\d\d) meeting\?$/.exec(m.question);
  if (!match || !m.description || m.resolution_source !== "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm") return;
  const [, change, month, year] = match;
  const date = /scheduled for ([A-Za-z]+) (\d{1,2})[-–](\d{1,2}), (20\d\d) according/.exec(m.description);
  if (!date || date[1] !== month || date[4] !== year || Number(date[3]) !== Number(date[2]) + 1) return;
  const day = Date.UTC(Number(year), monthNames.indexOf(month!), Number(date[3]));
  const end = Date.parse(m.end_date ?? "");
  if (!(day + 18 * 3600000 < end && end < day + 30 * 3600000)) return;
  const template = m.description.replace(month + " " + year, "MONTH YEAR")
    .replace(date[0], "scheduled for DATE according").replace(month + " meeting", "MONTH meeting");
  if (fingerprint(template) !== polyDecision) return;
  return "fed:" + day + ":" + (!change ? "H0" : change === "increase" ? "H25" : "C25");
}

function kalshiFed(m: KalshiMarket) {
  const match = /^If the Federal Reserve does a (Hike|Cut) of (0|25)bps on ([A-Za-z]+) (\d{1,2}), (20\d\d), then the market resolves to Yes\.$/.exec(m.rules_primary);
  if (!match || !kalshiDecisions.has(fingerprint(m.rules_secondary))) return;
  const [, action, points, month, date, year] = match;
  const code = action![0]! + points;
  const day = Date.UTC(Number(year), monthNames.indexOf(month!), Number(date));
  const close = Date.parse(m.close_time);
  if (!monthNames.includes(month!) || !(day + 17 * 3600000 < close && close < day + 20 * 3600000)
    || m.event_ticker !== "KXFEDDECISION-" + year!.slice(-2) + month!.slice(0, 3).toUpperCase()
    || m.ticker !== m.event_ticker + "-" + code
    || m.yes_sub_title !== (code === "H0" ? "Fed maintains rate" : action + " " + points + "bps")
    || m.title !== "Will the Federal Reserve " + action + " rates by " + points + "bps at their " + month + " " + year + " meeting?") return;
  return "fed:" + day + ":" + code;
}

// No fuzzy title joins. Retain every number, unit, comparison operator and
// exception. Identical titles can represent different strikes or fixing times.
function exactKey(title: string, rules: string, end: string) {
  const question = clean(title).replace(/^will /, "").replace(/\?$/, "");
  const rule = clean(rules).replace(/^(?:this market will resolve to ["']?yes["']? )?if (.+), then the market resolves to yes\.$/, "$1")
    .replace(/^this market will resolve to ["']?yes["']? if (.+)\.(?: otherwise,? (?:this market|it) will resolve to ["']?no["']?\.)?$/, "$1");
  return question.length > 10 && rule.length > 30 && Number.isFinite(Date.parse(end))
    ? JSON.stringify([question, rule, Date.parse(end)]) : undefined;
}

function polyKey(m: PredictionMarket) {
  if (typeof m.description !== "string" || !m.end_date || m.description.length > 5000) return;
  if (targetIds.includes(m.id)) {
    const target = targetForPolymarket(m);
    return target ? "target:" + target : undefined;
  }
  const fed = polyFed(m);
  if (fed) return fed;
  if (m.resolution_source && (typeof m.resolution_source !== "string" || !m.description.includes(m.resolution_source))) return;
  return exactKey(m.question, m.description, m.end_date);
}

function kalshiKey(m: KalshiMarket) {
  if (isTargetEvent(m.event_ticker)) {
    const target = targetForKalshi(m);
    return target ? "target:" + target : undefined;
  }
  if (m.event_ticker.startsWith("KXFEDDECISION-")) return kalshiFed(m);
  const label = clean(m.yes_sub_title);
  if (label !== "yes" && !clean(m.title).includes(label)) return;
  return exactKey(m.title, m.rules_primary + " " + m.rules_secondary, m.close_time);
}

function unique<T>(items: T[], key: (item: T) => string | undefined) {
  const result = new Map<string, T | null>();
  for (const item of items) {
    const id = key(item);
    if (id) result.set(id, result.has(id) ? null : item);
  }
  return result;
}

export function matchKalshi<T extends PredictionMarket>(markets: T[], quotes: KalshiMarket[], observedAt: string, now: number): T[] {
  const index = unique(quotes, kalshiKey), byTicker = unique(quotes, q => q.ticker);
  const contracts = unique(markets, polyKey), byId = unique(markets, m => m.id);
  const found = new Map<string, KalshiMarket>();
  for (const [key, market] of contracts) {
    const quote = index.get(key);
    if (market && quote && byTicker.get(quote.ticker) && byId.get(market.id)) found.set(market.id, quote);
  }
  return markets.map(m => {
    const quote = found.get(m.id);
    if (!quote) return m;
    const note = isTargetEvent(quote.event_ticker) ? targetRuleNote(m.id)
      : quote.event_ticker.startsWith("KXFEDDECISION-") ? decisionNote : null;
    const candidate = { ...m, kalshi_match: quote, ...(note ? { kalshi_rule_note: note } : {}) };
    return pairedOdds(candidate, observedAt, now) ? candidate : m;
  });
}

// The same contract can appear in the volume page and the curated batch.
// Prefer the newer copy, reject conflicting identities and never allow a
// repeated row within one source to turn into a second comparison.
export function joinMarketPages(main: PredictionMarket[], observed: string, extra: PredictionMarket[],
  extraObserved: string | undefined, quotes: KalshiMarket[], now: number, targetedOnly = false) {
  const base = unique(main, m => m.id);
  const added = unique(extra, m => m.id);
  const rows: PredictionMarket[] = [], unpaired: PredictionMarket[] = [];
  for (const [id, m] of base) {
    if (!m) continue;
    const other = added.get(id);
    if (added.has(id) && (!other || other.question !== m.question || other.slug !== m.slug
      || other.event_slug !== m.event_slug || other.end_date !== m.end_date || other.description !== m.description
      || other.category !== m.category || other.resolution_source !== m.resolution_source)) {
      // Keep browsing available; withhold the ambiguous comparison.
      unpaired.push(m);
    } else if (other && extraObserved && Date.parse(extraObserved) > Date.parse(observed)) {
      rows.push({ ...other, poly_observed_at: extraObserved });
    } else rows.push(extra.length ? { ...m, poly_observed_at: observed } : m);
  }
  if (extraObserved) for (const [id, m] of added) {
    if (m && !base.has(id)) rows.push({ ...m, poly_observed_at: extraObserved });
  }
  const joined = matchKalshi(rows, quotes, observed, now);
  const usable = joined.filter(m => m.kalshi_match || (!targetedOnly && base.has(m.id)));
  if (!targetedOnly) usable.push(...unpaired);
  // Preserve the main ranking as long as it fits the client's 200-row cap.
  if (usable.length > 200) usable.sort((a, b) => Number(!!b.kalshi_match) - Number(!!a.kalshi_match));
  return usable.slice(0, 200);
}

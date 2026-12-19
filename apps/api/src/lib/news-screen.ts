import { SEED_BEATS, type Beat } from "@rarebird/contracts";
import { mappingPriority } from "./attention-news-discovery.js";
import { jobId } from "./event-flow.js";
import type { Memory, Report } from "./memory.js";

const catalog = new Map(SEED_BEATS.map(beat => [beat.beat_id, beat]));
const ordinaryNames = new Set(["ball", "bill", "block", "box", "city", "gap", "match", "people", "post", "target"]);
const fruit = /\b(?:apple[- ](?:snails?|cider|juice|pie|soda|orchards?|harvest|trees?)|golden apple (?:awards?|teach\w*|educat\w*)|(?:candy|green|caramel) apples?)\b/i;
const company = /\b(?:AAPL|Apple Inc|iPhones?|iPads?|macOS|App Store|Tim Cook)\b/i;

// The catalog also contains common words, e.g. POST in "post-quantum".
// Apply guards to the individual match, never to the other assets in a story.
function incidental(beat: Beat, title: string) {
  if (beat.ticker === "AAPL") return fruit.test(title) && !company.test(title);
  if (beat.asset === "crypto" || !ordinaryNames.has(beat.label.toLowerCase())) return false;
  const symbol = beat.ticker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const named = new RegExp(`\\$${symbol}\\b|\\(${symbol}\\)|\\b(?:NYSE|NASDAQ):\\s*${symbol}\\b`, "i");
  if (named.test(title)) return false;
  const context = new RegExp(`\\b${beat.label}(?:['’]s)?\\s+(?:Inc|Corp(?:oration)?|Holdings|Group|Holding|Bancorp|Financial|Technologies|stock|shares|earnings|CEO|CFO|dividend|investors?|reports|announces|raises|cuts|acquires|launches|files|beats|misses|revises|forecasts|agrees|joins|discloses|expands|buys|sells|partners|unveils|confirms|faces|settles|appoints|warns|suspends|delays|halts|wins|loses|receives|to (?:buy|sell|acquire|merge|launch))\\b`, "i");
  return !context.test(title);
}

// Compare ordered words, not just overlap. Keep negatives, numbers, units,
// dates, questions and signs so a correction doesn't disappear as a copy.
export function headlineKey(report: Pick<Report, "title" | "source">): string {
  let text = report.title.normalize("NFKC").toLowerCase().trim();
  const publisher = report.source.normalize("NFKC").toLowerCase().trim();
  if (publisher && text.endsWith(publisher)) {
    const prefix = text.slice(0, -publisher.length);
    if (/\s[-–—|]\s*$/.test(prefix)) text = prefix.replace(/\s[-–—|]\s*$/, "");
  }
  const tokens = text.replace(/^(?:breaking(?: news)?|just in)\s*[:|–—-]\s*/, "")
    .replace(/[’‘]/g, "'").replace(/−/g, "-").replace(/\$(?=[a-z])/g, "")
    .match(/[\p{L}\p{N}]+(?:['.][\p{L}\p{N}]+)*|[+\-](?=[$€£]?\d)|[$€£%?]/gu) ?? [];
  if (!tokens.length) return text;
  const words = tokens.filter((word, i) => word !== "the" && word !== "an" && (word !== "a" || tokens[i - 1] === "class"));
  return (words.length >= 4 ? words : tokens).join(" ");
}

/** Run once on the bounded union of incoming and retained reports, before
 * spending any questions. Never transfer a score or refresh a publication time. */
export function screenReports(input: Report[], comparisons: Memory["comparisons"], attempted: Set<string>, now: number, freshOnly = false) {
  const keys = new Map(input.map(r => [r.id, headlineKey(r)]));
  const owner = new Map<string, Report>();
  const byId = new Map(input.map(r => [r.id, r]));
  for (const r of input) {
    for (const id of Object.keys(r.scores)) owner.set(id + ":" + keys.get(r.id), r);
  }
  // An existing Jev comparison is stronger evidence than a word match.
  for (const pair of comparisons) {
    if (pair.duplicate < .90) continue;
    const first = byId.get(pair.left), copy = byId.get(pair.right);
    if (!first || !copy) continue;
    for (const id of Object.keys(first.scores)) owner.set(id + ":" + keys.get(copy.id), first);
  }
  let candidates = 0, irrelevant = 0, duplicates = 0;
  // Prefer the earliest actual publication, even if a different outlet reposts it later.
  const ordered = [...input].sort((a, b) => Date.parse(a.published_at) - Date.parse(b.published_at)
    || Date.parse(a.first_seen_at) - Date.parse(b.first_seen_at) || a.id.localeCompare(b.id));
  for (const r of ordered) for (const id of r.candidates) {
    if (r.scores[id]) continue;
    candidates++;
    const beat = catalog.get(id);
    if (!beat || incidental(beat, r.title) || !mappingPriority(id, r.title, r.published_at, now)) {
      irrelevant++;
      continue;
    }
    const key = id + ":" + keys.get(r.id), existing = owner.get(key);
    if (existing) {
      duplicates++;
      // A syndicated alias must not get around a previous paid reservation.
      if (existing.scores[id] || !attempted.has(jobId("mapping", r.id, id))) continue;
    }
    owner.set(key, r);
  }
  // Apply the window after finding the earliest owner. A fresh syndicated
  // headline cannot reset its age. Prior judgments retain their full lifetime.
  let older = 0;
  const reports = ordered.flatMap(r => {
    const ids = r.candidates.filter(id => {
      if (r.scores[id]) return true;
      if (owner.get(id + ":" + keys.get(r.id)) !== r) return false;
      if (freshOnly && now - Date.parse(r.published_at) >= 3600_000) { older++; return false; }
      return true;
    });
    return ids.length ? [{ ...r, candidates: ids }] : [];
  }).reverse();
  return { reports, candidates, irrelevant, duplicates, older };
}

import { evaluateTypeSafeTyped, TYPESAFE_MODEL, type TypeSafeTypedInput } from "./typesafe.js";
import type { TypeSafeUsageLedger } from "./typesafe-usage.js";
import { VercelObjectStore, blobConflict } from "./blob-memory.js";

export type MarketJudgeInput = {
  market: { id: string; question: string; description?: string | null; outcomes: { name: string; price: number }[]; price_change_1d?: number | null; best_bid?: number | null; best_ask?: number | null; volume_24h?: number | null; end_date?: string | null };
  headlines: { title: string; source: string; published_at: string; url?: string }[];
};

const USAGE_PATH = "rarebird/v1/markets-judge-usage.json";
const CAPS = { questions: 240, calls: 40 };
const MATERIALITY = ["Not material", "Slightly material", "Relevant", "Material", "Decisive"];
const CONFIDENCE = ["Very low", "Low", "Medium", "High"];
const MAX_HEADLINES = 6;
const DAY = () => new Date().toISOString().slice(0, 10);
type Usage = { date: string; questions: number; calls: number };

async function reserve(store: VercelObjectStore, questions: number): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await store.read(USAGE_PATH);
    let current: Usage = { date: DAY(), questions: 0, calls: 0 };
    if (row) { try { current = JSON.parse(row.text) as Usage; } catch { current = { date: DAY(), questions: 0, calls: 0 }; } }
    if (current.date !== DAY()) current = { date: DAY(), questions: 0, calls: 0 };
    if (current.questions + questions > CAPS.questions || current.calls + 1 > CAPS.calls) throw new Error("judge_budget_exhausted");
    const next: Usage = { date: DAY(), questions: current.questions + questions, calls: current.calls + 1 };
    try { await store.write(USAGE_PATH, JSON.stringify(next), row?.etag ?? null, 1); return; }
    catch (error) { if (blobConflict(error)) continue; throw error; }
  }
  throw new Error("judge_budget_exhausted");
}

/** Bounded, daily-capped TypeSafe evaluation: is this headline set material to this exact market? */
export async function judgeMarketNews(input: MarketJudgeInput) {
  const market = input.market, headlines = input.headlines.slice(0, MAX_HEADLINES);
  const questions: TypeSafeTypedInput["questions"] = {};
  headlines.forEach((_, index) => {
    questions[`h${index}_relevant`] = { type: "noul", instructions: `Is headline h${index} materially relevant evidence for the fairness of this market's current price and its stated resolution rule? Judge the exact question; do not reward keyword overlap.`, criteria: { true: "Headline is material evidence bearing on this exact resolution rule.", false: "Headline is tangential, about a different subject, or already fully reflected." } };
  });
  questions.materiality = { type: "score", instructions: "How material is the supplied news to this market's resolution?", criteria: MATERIALITY };
  questions.direction = { type: "choice", instructions: "Which way should the yes/leading outcome probability move relative to its current price, on this evidence alone?", criteria: { higher: "Evidence supports a higher yes probability.", lower: "Evidence supports a lower yes probability.", unclear: "Evidence does not point clearly either way." } };
  questions.unpriced = { type: "noul", instructions: "Is it likely that the market has NOT yet priced in the most relevant supplied headlines, given the current price, the 24h move and the volume?", criteria: { true: "Odd movement and fresh news suggest the market may not have priced this in.", false: "Price/volume already appear to reflect the news, or the news is immaterial." } };
  questions.confidence = { type: "score", instructions: "How confident are you in these judgments given the evidence supplied?", criteria: CONFIDENCE };

  const state = {
    policy: "markets-news-judge", version: "1", as_of: new Date().toISOString(),
    market: { question: market.question.slice(0, 500), resolution_rule: (market.description ?? "").slice(0, 1500), outcomes: market.outcomes.slice(0, 8).map(o => ({ name: String(o.name).slice(0, 120), price: o.price })), price_change_1d: market.price_change_1d ?? null, closes: market.end_date ?? null, volume_24h: market.volume_24h ?? null },
    headlines: headlines.map((h, i) => ({ id: `h${i}`, title: h.title.slice(0, 300), source: h.source.slice(0, 120), published_at: h.published_at })),
  };
  const typedInput: TypeSafeTypedInput = { model: TYPESAFE_MODEL, state, questions };
  const store = new VercelObjectStore();
  const ledger: TypeSafeUsageLedger = {
    async start() { await reserve(store, Object.keys(questions).length); },
    async complete() { /* pending reservation stays counted: conservative */ },
  };
  const output = await evaluateTypeSafeTyped(typedInput, fetch, { scope: "manual", ledger, group_id: `market:${market.id}` });

  const noul = (id: string) => { const a = output.answers[id]; return a && a.type === "noul" ? a.noul : 0; };
  const scoreIndex = (id: string) => { const a = output.answers[id]; return a && a.type === "score" ? Math.round(a.score) : null; };
  const choice = (id: string) => { const a = output.answers[id]; return a && a.type === "choice" ? a.choice : null; };
  const materiality = scoreIndex("materiality"), confidence = scoreIndex("confidence"), direction = choice("direction"), unpriced = noul("unpriced");
  const headlineResults = headlines.map((headline, index) => ({ title: headline.title, source: headline.source, published_at: headline.published_at, url: headline.url ?? null, relevance: noul(`h${index}_relevant`) }));
  const relevant = headlineResults.filter(h => h.relevance >= 0.5).sort((a, b) => b.relevance - a.relevance);
  const dirLabel = direction === "higher" ? "higher" : direction === "lower" ? "lower" : "no clear direction";
  const summary = relevant.length
    ? `${relevant.length} of ${headlines.length} headlines are materially relevant. TypeSafe reads the evidence as pointing ${dirLabel} for the leading outcome, materiality ${(MATERIALITY[materiality ?? 0] ?? "unknown").toLowerCase()}, confidence ${(CONFIDENCE[confidence ?? 0] ?? "unknown").toLowerCase()}, with a ${Math.round(unpriced * 100)}% chance the market has not priced it in yet.`
    : `TypeSafe found no materially relevant headline among the ${headlines.length} supplied. It does not claim the market is correctly priced — only that this evidence does not move it.`;

  return {
    model: output.model, request_hash: output.request_hash, request_id: output.request_id, cached: output.cached, usage: output.usage, generated_at: new Date().toISOString(),
    results: { materiality: materiality != null ? { index: materiality, label: MATERIALITY[materiality] ?? "unknown" } : null, direction: direction ? { value: direction, confidence: null } : null, confidence: confidence != null ? { index: confidence, label: CONFIDENCE[confidence] ?? "unknown" } : null, unpriced_probability: unpriced, headlines: headlineResults, relevant },
    summary,
  };
}

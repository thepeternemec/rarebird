import { z } from "zod";
import { SEED_BEATS, developmentScope, CORE_REQUEST_SCHEMAS, SearchRequestSchema, AssetRequestSchema, FeedRequestSchema, AttentionAssessmentQuerySchema,
  ResearchRequestSchema, type Beat, type AttentionAssessmentFeedResponse, type AssetEngineResponse, type EventFlowResponse,
  type ResearchResponse, type ResearchEvidence, type CoreToolName } from "@rarebird/contracts";
import { assetView, resolveResearchAssets } from "./research-core.js";
import { NewsError } from "./env.js";
import { readMemory } from "./blob-memory.js";
import { newsBatchReady, newsMatchingStatus, newsWorkerStatus, RETENTION_MS, REFRESH_MS, useful, iso, pruneMemory, type Memory, type Quote, type Report } from "./memory.js";
import { headlineKey } from "./news-screen.js";
import { attentionCandidates, mappingCounts } from "./refresh.js";
import { newsDiscoveryPage, developmentRank } from "./attention-news-discovery.js";
import { rankAttentionAssessments } from "./attention-assessment.js";
import { workspaceMovements } from "./workspace-movements.js";
import { typeSafeAssetIds } from "./typesafe.js";

const byId = new Map(SEED_BEATS.map(b => [b.beat_id, b]));
const LIMITATIONS = ["Coverage is a bounded rolling 12-hour snapshot, not an exhaustive real-time market scan.",
  "Semantic scores prioritize investigation; they are not verified facts, causal findings or price forecasts.",
  "Reads do not collect, call a model, write counters, notify or trade. Check original timestamps and expiry."];
const key = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/gu, " ").trim();
export const isCoreTool = (name: string): name is CoreToolName => Object.hasOwn(CORE_REQUEST_SCHEMAS, name);
export function searchAssets(raw: unknown) {
  const input = SearchRequestSchema.parse(raw), query = key(input.query.replace(/^\$/, ""));
  const score = (b: Beat) => [b.ticker, b.label, ...b.keywords].some(a => key(a) === query) ? 0 : key(b.label).startsWith(query) ? 1 : 2;
  const found = SEED_BEATS.filter(b => (!input.asset_type || (b.asset ?? "equity") === input.asset_type) && (!query || [b.ticker, b.label, ...b.keywords].some(a => key(a).includes(query))))
    .sort((a, b) => score(a) - score(b) || a.label.localeCompare(b.label));
  const items = found.slice(input.offset, input.offset + input.limit).map(assetView), more = input.offset + items.length < found.length;
  return { status: items.length ? "ready" : "empty", items, total: found.length, pagination: { offset: input.offset, limit: input.limit, has_more: more, next_offset: more ? input.offset + items.length : null }, limitations: [LIMITATIONS[0]] };
}
export function resolveAsset(selector: string) {
  const resolved = resolveResearchAssets(selector, selector.startsWith("b_") ? [selector] : undefined);
  return resolved.assets.length === 1 && !resolved.issue ? { asset: resolved.assets[0]!, issue: null } : { asset: null,
    issue: { status: resolved.candidates.length || resolved.assets.length > 1 ? "needs_clarification" : "not_found", asset: null,
      candidates: resolved.candidates.length ? resolved.candidates : resolved.assets.map(assetView), message: resolved.issue ?? "Choose one exact stock or crypto identity." } };
}
export const quoteFresh = (q: Quote | undefined, now: number) => !!q && Date.parse(q.observed_at) <= now && now - Date.parse(q.observed_at) <= REFRESH_MS + 120_000 && now - Date.parse(q.collected_at) <= REFRESH_MS + 120_000;
export function assetQuote(memory: Memory, id: string, now: number) {
  const q = memory.quotes[id];
  return { status: q ? quoteFresh(q, now) ? "fresh" : "stale" : "unavailable", price_usd: q?.price ?? null,
    observed_at: q?.observed_at ?? null, source: q ? `${q.provider}${q.provider === "alpaca" ? ` ${q.feed}` : ""}` : null,
    source_url: q?.source_url ?? null, kind: q?.kind ?? null, change_percent: q?.change_percent ?? null, change_horizon: q?.change_horizon ?? null,
    coverage: q?.provider === "alpaca" && q.feed === "iex" ? "IEX only; not consolidated US-market coverage." : q ? "Provider reference observation; not an execution quote." : "No identified market observation is saved; reporting is not a quote." };
}
export function acceptedReports(memory: Memory, id: string) {
  const seen = new Set<string>();
  return memory.reports.filter(r => useful(r.scores[id])).sort((a, b) => Date.parse(a.published_at) - Date.parse(b.published_at) || a.id.localeCompare(b.id))
    .filter(r => {
      const headline = headlineKey(r);
      if (seen.has(headline) || memory.comparisons.some(p => p.right === r.id && p.duplicate >= .90 && memory.reports.some(other => other.id === p.left && useful(other.scores[id])))) return false;
      seen.add(headline); return true;
    });
}
function item(r: Report, id: string) {
  const j = r.scores[id]!;
  return { id: r.id, report_id: r.id, beat_id: id, title: r.title, url: r.url, source: r.source, published_at: r.published_at,
    first_indexed_at: r.first_seen_at, known_at: r.first_seen_at, scored_at: j.scored_at, expires_at: iso(Date.parse(r.published_at) + RETENTION_MS),
    identity: j.identity, relevance: j.relevance, novelty: j.novelty, materiality: j.materiality,
    positive_development: j.favorable, negative_development: j.adverse, model: j.model, request_hash: j.request_hash,
    scores: { identity: j.identity, relevance: j.relevance, novelty: j.novelty, materiality: j.materiality, favorable: j.favorable, adverse: j.adverse },
    provenance: { model: j.model, request_hash: j.request_hash, scored_at: j.scored_at } };
}
const Cursor = z.object({ v: z.literal(1), asset: z.string(), epoch: z.string(), mode: z.enum(["changes", "history"]), position: z.number().int().nonnegative(), issued: z.number().int() }).strict();
const encode = (value: z.infer<typeof Cursor>) => Buffer.from(JSON.stringify(value)).toString("base64url");
export function feedFor(memory: Memory, id: string, now: number, cursor?: string, before?: string) {
  let state: z.infer<typeof Cursor> | undefined;
  if (cursor || before) {
    try { state = Cursor.parse(JSON.parse(Buffer.from((cursor ?? before)!, "base64url").toString())); }
    catch { throw new NewsError("invalid_cursor", "Start a new 12-hour feed baseline; this cursor is invalid or from the retired database feed.", 400); }
    if (state.asset !== id || state.mode !== (before ? "history" : "changes") || state.issued > now) throw new NewsError("invalid_cursor", "Cursor belongs to a different asset or direction.", 400);
    if (state.epoch !== memory.epoch || state.issued <= now - RETENTION_MS) throw new NewsError("expired_cursor", "The 12-hour memory changed or this cursor expired. Start a new feed baseline.", 410);
  }
  const accepted = acceptedReports(memory, id), all = accepted.filter(r => !state || (before ? r.scores[id]!.sequence < state.position : r.scores[id]!.sequence > state.position))
    .sort((a, b) => before ? b.scores[id]!.sequence - a.scores[id]!.sequence : a.scores[id]!.sequence - b.scores[id]!.sequence);
  const page = all.slice(0, 50), issued = state?.issued ?? now;
  const position = page.at(-1)?.scores[id]?.sequence ?? state?.position ?? memory.sequence;
  const cursorValue = encode({ v: 1, asset: id, epoch: memory.epoch, mode: "changes", position: before ? memory.sequence : position, issued });
  const relevant = memory.reports.filter(r => r.candidates.includes(id)), { pending } = mappingCounts(memory, id);
  const status = !memory.generated_at ? "unavailable" : newsBatchReady(memory, now, pending) ? "ready" : "partial";
  return { status, items: page.map(r => item(r, id)), cursor: cursorValue,
    history_cursor: page.length ? encode({ v: 1, asset: id, epoch: memory.epoch, mode: "history", position: Math.min(...page.map(r => r.scores[id]!.sequence)), issued }) : null,
    has_more: all.length > page.length, order: before ? "scoring_completion_descending" : "scoring_completion_ascending", window_hours: 12,
    coverage: { status, news_requests: memory.coverage.news_requests, news_succeeded: memory.coverage.news_sources, candidates: relevant.length, accepted: accepted.length, pending,
      last_success_at: memory.generated_at, notes: ["Only saved identity ≥0.90, relevance ≥0.65 and materiality ≥0.40 are returned.", "Cursor order follows committed scoring sequence, including late-scored evidence; it does not depend on database timestamps.", ...memory.coverage.notes] },
    limitations: LIMITATIONS };
}
export function attentionFor(memory: Memory, raw: unknown, now: number, options?: { workspace: boolean }): AttentionAssessmentFeedResponse {
  const input = AttentionAssessmentQuerySchema.parse(raw);
  const matches = (row: { asset: string; beat_id: string }) => (!input.asset || row.asset === input.asset) && (!input.beat_id || row.beat_id === input.beat_id);
  const moves = options?.workspace ? workspaceMovements(memory, input, now) : undefined;
  const page = newsDiscoveryPage(attentionCandidates(memory, now, moves?.observe).filter(matches), now, memory);
  const discoveries = page.rows.sort((a, b) => developmentRank(b) - developmentRank(a));
  const developments = new Map(discoveries.map(d => [d.beat_id, d.development]));
  const ranked = rankAttentionAssessments(memory.assessments.filter(a => matches(a) && Date.parse(a.expires_at) > now && Date.parse(a.evaluated_at) <= now), now)
    .map(row => {
      const development = developments.get(row.beat_id);
      const lead = row.lead_report_id === undefined ? row.news[0]?.report_id : row.lead_report_id;
      return development && development.report_id === lead && row.finding !== "conflicting_evidence"
        ? { ...row, development } : row;
    }).sort((a, b) => developmentRank(b) - developmentRank(a));
  const ranking = ranked.slice(0, input.limit);
  const visibleDiscoveries = discoveries.slice(0, input.limit);
  const paired = visibleDiscoveries.filter(row => row.development?.pairing).map(row => row.ticker);
  const notes = [...memory.coverage.notes];
  if (page.eligible > visibleDiscoveries.length) {
    notes.unshift(`Showing ${visibleDiscoveries.length} of ${page.eligible} assets with qualifying reports. First-hour developments take priority.`);
  }
  if (memory.coverage.reports_truncated) notes.unshift("The saved report limit was reached during collection.");
  if (ranked.length > ranking.length) notes.unshift(`Showing ${ranking.length} of ${ranked.length} active assessments.`);
  if (paired.length) notes.unshift(`Early signals · ${paired.join(", ")} · Sampled price stayed within 0.5% and odds within 2 percentage points around publication.`);
  else if (memory.generated_at && (!input.asset || input.asset === "crypto") && memory.polymarket) {
    const waiting = visibleDiscoveries.filter(row => row.asset === "crypto" && row.development && row.development.phase !== "moving");
    notes.push(waiting.length
      ? `Early signals · ${waiting.map(row => row.ticker).join(", ")} still need comparable price and odds samples around publication.`
      : "Early signals · No first-hour crypto story in this view passed both the news and market checks.");
  }
  const truncated = !!memory.coverage.reports_truncated || page.truncated || ranked.length > ranking.length || discoveries.length > visibleDiscoveries.length;
  const { pending, reserved } = mappingCounts(memory, input.beat_id, input.asset);
  const complete = !truncated && newsBatchReady(memory, now, pending);
  return { status: !memory.generated_at ? "unavailable" : !ranking.length && !discoveries.length ? "empty" : complete ? "ready" : "partial", generated_at: memory.generated_at ?? iso(now),
    valid_until: iso(Math.min(now + REFRESH_MS, ...ranking.map(a => Date.parse(a.expires_at)), ...visibleDiscoveries.map(d => Date.parse(d.expires_at)))),
    policy: "combined-asset-attention", version: "1", ranking, news_discoveries: visibleDiscoveries, ...moves?.result(visibleDiscoveries),
    coverage: { candidate_assets: new Set(memory.reports.flatMap(r => r.candidates)).size, evaluated_assets: ranking.length,
      market_assets: Object.keys(memory.quotes).length, news_assets: new Set(memory.reports.flatMap(r => Object.keys(r.scores))).size,
      excluded_assets: 0, truncated, news_requests: memory.coverage.news_requests, news_succeeded: memory.coverage.news_sources,
      pending_mappings: pending, reserved_unscored: reserved, eligible_discoveries: page.eligible,
      matching_status: newsMatchingStatus(memory, now, pending), worker_status: newsWorkerStatus(memory, now),
      worker_last_success_at: memory.generated_at, notes: notes.slice(0, 20) }, limitations: LIMITATIONS };
}
export function assetOverview(memory: Memory, raw: unknown, now: number) {
  const resolved = resolveAsset(AssetRequestSchema.parse(raw).asset); if (!resolved.asset) return resolved.issue;
  const asset = resolved.asset, quote = assetQuote(memory, asset.beat_id, now), news = feedFor(memory, asset.beat_id, now), attention = attentionFor(memory, { beat_id: asset.beat_id, limit: 1 }, now);
  return { status: quote.status === "unavailable" && news.status === "unavailable" ? "unavailable" : "partial", generated_at: memory.generated_at ?? iso(now), asset: assetView(asset), quote, news, attention,
    coverage: { quote: quote.status, news: news.coverage.status, attention: attention.status }, limitations: LIMITATIONS };
}
export function research(memory: Memory, raw: unknown, now: number): ResearchResponse {
  const request = ResearchRequestSchema.parse(raw);
  const scope = request.beat_ids?.length ? null : developmentScope(request.question);
  const resolved = scope ? { assets: [], candidates: [], issue: null } : resolveResearchAssets(request.question, request.beat_ids);
  const broad = !!scope || (!resolved.assets.length && !resolved.candidates.length && !request.beat_ids?.length
    && /attention|discover|opportunit|unusual|emerging|gainer|loser|spotlight/i.test(request.question));
  const attention = broad ? attentionFor(memory, { limit: 3, asset: scope === "all" ? undefined : scope ?? undefined }, now) : null;
  const fresh = new Map((attention?.news_discoveries ?? []).filter(row => developmentRank(row) > 0).map(row => [row.beat_id, row]));
  const otherFindings = attention && !scope ? [...attention.ranking, ...(attention.news_discoveries ?? [])] : [];
  const ids = [...fresh.keys(), ...otherFindings.map(row => row.beat_id)];
  const selected = broad ? [...new Set(ids)].slice(0, 3).map(id => byId.get(id)!) : resolved.assets.slice(0, 3);
  const evidence: ResearchEvidence[] = [], text: string[] = [], assessments = memory.assessments.filter(a => selected.some(b => b.beat_id === a.beat_id) && Date.parse(a.expires_at) > now);
  const priceQuestion = /\bprice\b|\bquote\b|trading at|how much.*worth/i.test(request.question), forecast = /probabilit|chance|will .*?(rise|fall|up|down)|next hour|next \d+ (?:minute|hour)/i.test(request.question);
  for (const asset of selected) {
    const discovery = fresh.get(asset.beat_id);
    const q = memory.quotes[asset.beat_id], stories = acceptedReports(memory, asset.beat_id).sort((a, b) =>
      Number(b.id === discovery?.report.report_id) - Number(a.id === discovery?.report.report_id) || Date.parse(b.published_at) - Date.parse(a.published_at));
    if (q) evidence.push({ id: `price:${asset.beat_id}`, beat_id: asset.beat_id, kind: "measurement", text: `${asset.ticker}: $${q.price} at ${q.observed_at}${q.change_percent !== null ? `; ${q.change_percent.toFixed(2)}% over ${q.change_horizon}` : ""}.`, source: q.provider, url: q.source_url, observed_at: q.observed_at, freshness: quoteFresh(q, now) ? "fresh" : "stale" });
    for (const r of stories.slice(0, 3)) { const j = r.scores[asset.beat_id]!; evidence.push({ id: r.id, beat_id: asset.beat_id, kind: "report", text: r.title, source: r.source, url: r.url, observed_at: r.published_at, freshness: "fresh",
      judgments: { identity: j.identity, relevance: j.relevance, novelty: j.novelty, materiality: j.materiality, favorable: j.favorable, adverse: j.adverse, model: j.model, scored_at: j.scored_at } }); }
    const assessment = assessments.find(a => a.beat_id === asset.beat_id), lead = stories[0];
    if (priceQuestion) text.push(q ? `${asset.label}’s ${quoteFresh(q, now) ? "latest saved" : "last available, stale"} price is $${q.price.toLocaleString("en-US", { maximumSignificantDigits: 7 })}, observed ${q.observed_at}.` : `${asset.label}’s current price is unavailable in the saved market feed.`);
    else if (discovery?.development && lead?.id === discovery.report.report_id) {
      text.push(`${asset.ticker} · ${lead.source} reports “${lead.title}”. ${discovery.development.next_check}`);
    }
    else if (assessment) text.push(`${asset.ticker}: ${assessment.what_changed} ${assessment.why_now}`);
    else if (lead) text.push(`${asset.ticker}: ${lead.source} reports “${lead.title}”. This is relevant reporting to investigate; ${quoteFresh(q, now) ? "the saved price alone cannot show whether it is already reflected in the market" : "a timely market response has not been established"}.`);
    else text.push(`${asset.ticker}: there is no useful scored reporting or current attention assessment in the 12-hour snapshot. That does not establish that nothing has happened.`);
  }
  if (forecast) text.unshift("Rarebird has no calibrated probability for that future price target. Jev’s relevance and attention scores cannot be turned into a percentage chance of a return.");
  const issue = selected.length ? null
    : scope ? "No developing reports passed the checks in the last hour. Coverage is partial."
    : broad ? "No current findings are available. The next completed batch may identify new developments."
    : resolved.issue ?? "Name a stock or cryptocurrency, or ask which assets currently deserve attention.";
  const support = fresh.size ? evidence.filter(e => e.kind === "report" && fresh.get(e.beat_id)?.report.report_id === e.id) : [];
  const reasons = support.length ? support : evidence.slice(0, 1);
  const answerText = (text.join(" ") || issue || "Evidence is unavailable.").slice(0, 900);
  return { version: "question-research-v1", question: request.question, generated_at: iso(now), status: issue && !broad ? "needs_clarification" : evidence.length ? "partial" : "unavailable",
    method: priceQuestion ? "measured" : "evidence_only", context: request.context,
    answer: evidence.length ? { answer: answerText, reasoning: reasons.map(e => ({ kind: "observation" as const, claim: e.text.slice(0, 500), evidence_ids: [e.id] })),
      unknowns: ["Coverage is partial. A price move and nearby reporting do not establish cause or predict the next move."], next_checks: fresh.size ? [...new Set([...fresh.values()].map(row => row.development!.next_check))] : ["Check the next saved snapshot and the original source before acting."] } : null,
    message: evidence.length ? null : answerText, generation_error: null,
    assets: selected.map(a => ({ ...assetView(a), news_status: acceptedReports(memory, a.beat_id).length ? "partial" : "unavailable", market_status: assetQuote(memory, a.beat_id, now).status, coverage_truncated: true, reports_scanned: memory.reports.filter(r => r.candidates.includes(a.beat_id)).length, limitations: LIMITATIONS })),
    candidates: resolved.candidates, evidence, limitations: LIMITATIONS, attention_assessments: assessments,
    flow: [{ step: "Read saved 12-hour market and news evidence", status: evidence.length ? "complete" : "limited" }, { step: "New model evaluation", status: "skipped" }] };
}
export function eventFlow(memory: Memory, id: string | undefined, now: number): EventFlowResponse {
  const reports = memory.reports.filter(r => !id || r.candidates.includes(id)).slice(0, 50);
  const events = reports.map(r => ({ event_id: `e_${r.id.slice(2)}`, version: 1, title: r.title, first_recorded_at: r.first_seen_at,
    updated_at: memory.generated_at ?? r.first_seen_at, status: r.candidates.every(beat => (id && beat !== id) || r.scores[beat]) ? "scored" as const : "pending" as const,
    reports: [{ report_id: r.id, title: r.title, source: r.source, url: r.url, published_at: r.published_at, first_seen_at: r.first_seen_at,
      topics: r.candidates.filter(beat => !id || beat === id).map(beat => {
        const j = r.scores[beat], asset = byId.get(beat)!;
        return { ...assetView(asset), identity_probability: j?.identity ?? null, relevance_probability: j?.relevance ?? null, novelty_probability: j?.novelty ?? null,
          materiality_probability: j?.materiality ?? null, positive_development_probability: j?.favorable ?? null, negative_development_probability: j?.adverse ?? null,
          status: j ? "scored" as const : "pending" as const, model: j?.model ?? null, request_hash: j?.request_hash ?? null, scored_at: j?.scored_at ?? null, market: null };
      }) }], relationships: memory.comparisons.filter(p => p.left === r.id || p.right === r.id).map(p => ({ left_report_id: p.left, right_report_id: p.right,
        same_event_probability: p.same_event, duplicate_probability: p.duplicate, status: "scored" as const, model: p.model, request_hash: p.request_hash, scored_at: p.scored_at })) }));
  const topics = events.flatMap(e => e.reports[0]!.topics);
  const scored = topics.filter(t => t.status === "scored").length;
  return { status: memory.generated_at ? "partial" : "unavailable", generated_at: memory.generated_at ?? iso(now), events,
    coverage: { events_returned: events.length, reports_returned: reports.length, scored_mappings: scored,
      pending_mappings: topics.length - scored, failed_mappings: 0, scope: "persisted_bounded_candidates", latest_source_at: reports[0]?.published_at ?? null },
    processing: { enabled: memory.coverage.scoring !== "disabled", status: memory.generated_at ? "idle" : "disabled", last_run_at: memory.generated_at, last_success_at: memory.generated_at,
      model: memory.traces.at(-1)?.output.model ?? null, method: "typesafe_semantic_probabilities", daily_question_cap: null, questions_reserved_today: null, reason: "One bounded batch every ten minutes; no minute-level coordination." },
    pagination: { limit: 50, has_more: false, next_before: null }, limitations: LIMITATIONS };
}
export function assetFeed(memory: Memory, id: string, now: number): AssetEngineResponse {
  const asset = byId.get(id); if (!asset) throw new NewsError("not_found", "Unknown asset identity.", 404);
  const rows = memory.reports.filter(r => r.candidates.includes(id)).slice(0, 50), q = memory.quotes[id];
  return { version: "typesafe-asset-v1", status: rows.some(r => r.scores[id]) ? "evaluated" : "not_evaluated", asset: assetView(asset), generated_at: memory.generated_at ?? iso(now),
    thresholds: { identity: .90, relevance: .65, review: .5 }, feed: { status: memory.generated_at && now - Date.parse(memory.generated_at) < REFRESH_MS + 120_000 ? "fresh" : "unavailable", last_success_at: memory.generated_at, window_hours: 12, records_read: rows.length, has_more: false, next_before_id: null },
    market: { provider: q?.provider ?? null, instrument: q?.symbol ?? null, status: q ? quoteFresh(q, now) ? "fresh" : "stale" : "unavailable", price_usd: q?.price ?? null, observed_at: q?.observed_at ?? null, source_url: q?.source_url ?? null },
    headlines: rows.map(r => ({ id: r.id.slice(2), title: r.title, url: r.url, source: r.source, published_at: r.published_at, first_indexed_at: r.first_seen_at })), judgments: [],
    model: null, request_id: null, request_hash: null, usage: null, cached: true, message: "Read saved source-level judgments alongside this feed.", limitations: LIMITATIONS };
}
export function typeSafeData(memory: Memory, id: string | undefined, now: number) {
  const records = memory.traces.slice().reverse().filter(t => !id || typeSafeAssetIds(t.input.state).includes(id)).map(t => ({
    id: t.output.request_hash, capture: "full", scope: "events", status: "succeeded", started_at: t.at, completed_at: t.at,
    model: t.output.model, requested_model: t.input.model, request_hash: t.output.request_hash, request_id: t.output.request_id,
    asset_ids: typeSafeAssetIds(t.input.state), question_count: Object.keys(t.input.questions).length, input_tokens: t.output.usage.input_tokens, output_tokens: t.output.usage.output_tokens,
    failure_code: null, input: t.input, output: t.output, stored_judgments: [] }));
  return { status: "ready", generated_at: iso(now), records, pagination: { has_more: false, next_before: null }, limitations: ["At most eight recent successful batch payloads within 12 hours. Failed/pending cost receipts contain no original source payload and are operator-only."] };
}
export async function callCoreTool(name: CoreToolName, raw: unknown, reader = readMemory, suppliedNow?: number) {
  if (name === "rarebird_search") return searchAssets(raw);
  // Validate requests before storage access, including ambiguous selectors.
  const parsed = CORE_REQUEST_SCHEMAS[name].parse(raw);
  if (name === "rarebird_asset" || name === "rarebird_feed") { const resolved = resolveAsset((parsed as { asset: string }).asset); if (!resolved.asset) return resolved.issue; }
  const saved = await reader(), now = suppliedNow ?? Date.now(), memory = pruneMemory(saved, now);
  if (name === "rarebird_attention") return attentionFor(memory, parsed, now);
  if (name === "rarebird_asset") return assetOverview(memory, parsed, now);
  if (name === "rarebird_feed") { const input = FeedRequestSchema.parse(parsed), asset = resolveAsset(input.asset).asset!; return { asset: assetView(asset), ...feedFor(memory, asset.beat_id, now, input.cursor, input.before) }; }
  return research(memory, parsed, now);
}

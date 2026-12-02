"use client";

import Link from "next/link";
import { EventFlowResponseSchema } from "@rarebird/contracts";
import { useEffect, useRef, useState } from "react";
import { Activity, ArrowDown, ArrowRight, ArrowUpRight, ChevronDown, GitBranch, Layers3, RefreshCw } from "lucide-react";
import { API_BASE } from "./content";
import { DEFAULT_ASSET_THRESHOLDS, dailyQuestionLimit, estimatedUsd, eventStatusText, eventTopics, mappingRoute, mappingRouteLabels, mergeEvents, probability, relationshipLabel, sourceHref, type EventFlowResponse, type EventScore, type EventTopic, type FlowEvent } from "./event-flow-data";
import "./event-flow.css";

function Timestamp({ value }: { value: string | null | undefined }) {
  if (!value || !Number.isFinite(Date.parse(value))) return <span>Not recorded</span>;
  return <time dateTime={value}>{new Date(value).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC</time>;
}
function Score({ label, value, scored }: { label: string; value: number | null; scored: boolean }) {
  const text = probability(scored ? value : null);
  return <div className="ef-score"><div><span>{label}</span><strong>{text}</strong></div><span className="ef-score-track" aria-hidden="true"><span style={{ width: text === "Not scored" ? "0%" : `${value! * 100}%` }} /></span></div>;
}
function Provenance({ score }: { score: EventScore }) {
  return <p className="ef-provenance">{score.status === "scored" ? "Scored" : score.status === "failed" ? "Scoring failed" : "Scoring pending"} · <Timestamp value={score.scored_at} /><br />Model: {score.model ?? "not recorded"} · Request: <code>{score.request_hash ?? "not recorded"}</code></p>;
}
function MappingRoute({ topic }: { topic: EventTopic }) {
  const route = mappingRoute(topic);
  return <span className="ef-mapping-route" data-route={route}>{mappingRouteLabels[route]}</span>;
}
export function EventCard({ event, onTopic }: { event: FlowEvent; onTopic: (id: string, label: string) => void }) {
  const topics = eventTopics(event);
  return <article className="ef-event" data-status={event.status}>
    <div className="ef-event-marker" aria-hidden="true"><Layers3 size={16} /></div>
    <header className="ef-event-header"><div className="ef-event-meta"><span className="ef-state" data-state={event.status}>{event.status === "scored" ? "Scored candidate" : event.status === "stale" ? "Stale scoring" : event.status === "failed" ? "Scoring failed" : "Awaiting scoring"}</span><span>Updated <Timestamp value={event.updated_at} /></span></div>
      <h3>{event.title}</h3>
      <p className="ef-candidate-label">Candidate topics · retrieval is not acceptance</p><div className="ef-topics" aria-label="Candidate topics">{topics.map(topic => <button type="button" key={topic.beat_id} onClick={() => onTopic(topic.beat_id, topic.label)}>{topic.label}<span>{topic.asset}</span></button>)}</div>
      <p className="ef-event-counts">{event.reports.length} original {event.reports.length === 1 ? "report" : "reports"}<span>·</span>{event.relationships.length} report {event.relationships.length === 1 ? "comparison" : "comparisons"}<span>·</span>Version {event.version}</p>
      <div className="ef-quick-scores" aria-label="Stored probability preview">{event.reports[0]?.topics.slice(0, 2).map(mapping => <div key={mapping.beat_id}><span>Lead report → {mapping.label}</span><MappingRoute topic={mapping} /><strong>Identity {probability(mapping.status === "scored" ? mapping.identity_probability : null)}</strong><small>Relevance {probability(mapping.status === "scored" ? mapping.relevance_probability : null)}</small></div>)}{event.relationships[0] && <div><span>First assessed report pair</span><strong>Same event {probability(event.relationships[0].status === "scored" ? event.relationships[0].same_event_probability : null)}</strong><small>Duplicate {probability(event.relationships[0].status === "scored" ? event.relationships[0].duplicate_probability : null)}</small></div>}</div>
    </header>
    <details className="ef-detail"><summary><span>Trace sources & probabilities</span><ChevronDown size={17} aria-hidden="true" /></summary>
      <div className="ef-detail-body"><div className="ef-detail-heading"><span className="ef-eyebrow">01 / Original reporting</span><p>Headlines are the publishers’ words. Topic mappings below are model judgments, not verified identities.</p><p>Mapping display policy: accept at identity ≥{probability(DEFAULT_ASSET_THRESHOLDS.identity)} and relevance ≥{probability(DEFAULT_ASSET_THRESHOLDS.relevance)}; otherwise review when both are ≥{probability(DEFAULT_ASSET_THRESHOLDS.review)}, or exclude. Missing or failed judgments remain unscored. These thresholds are not calibrated accuracy; display decisions do not rewrite feeds or hide original reports.</p></div>
        <ol className="ef-source-timeline">{event.reports.map((report, index) => <li key={report.report_id} id={`report-${event.event_id}-${index}`}><div className="ef-source-number">{String(index + 1).padStart(2, "0")}</div><div className="ef-source-content"><p className="ef-source-meta">{report.source} · Published <Timestamp value={report.published_at} /></p><h4><a href={sourceHref(report.url)} target="_blank" rel="noreferrer">{report.title} <ArrowUpRight size={14} aria-hidden="true" /></a></h4><p className="ef-provenance">First seen <Timestamp value={report.first_seen_at} /></p>
          <div className="ef-mappings">{report.topics.map(topic => <section className="ef-mapping" key={topic.beat_id} aria-label={`${topic.label} mapping`}><div className="ef-mapping-title"><strong>{topic.label}</strong><code>{topic.beat_id}</code><MappingRoute topic={topic} /></div><Score label="Asset identity" value={topic.identity_probability} scored={topic.status === "scored"} /><Score label="Market relevance" value={topic.relevance_probability} scored={topic.status === "scored"} /><Score label="Novelty" value={topic.novelty_probability} scored={topic.status === "scored"} /><Score label="Materiality" value={topic.materiality_probability} scored={topic.status === "scored"} /><Provenance score={topic} />{topic.market && <div className="ef-market-context"><span>Market context at scoring · {topic.market.status}</span><strong>{topic.market.price_usd === null ? "Price unavailable" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 8 }).format(topic.market.price_usd)}</strong><p>{topic.market.provider ?? "Provider not recorded"} · {topic.market.instrument ?? "Instrument not recorded"} · <Timestamp value={topic.market.observed_at} />{sourceHref(topic.market.source_url ?? "") && <> · <a href={sourceHref(topic.market.source_url!)} target="_blank" rel="noreferrer">Market source</a></>}</p><small>Stored observation, not a current quote or evidence of causality.</small></div>}</section>)}</div>
        </div></li>)}</ol>
        <div className="ef-detail-heading"><span className="ef-eyebrow">02 / Report relationships</span><p>Same event means reporting on one development. Duplicate means substantially repeated reporting. “Likely duplicate” requires both probabilities ≥90%; low probability means ≤10%. These display thresholds are policy, not validated accuracy. Every source remains visible.</p></div>
        {event.relationships.length ? <div className="ef-pairs">{event.relationships.map((pair, index) => {
          const left = event.reports.findIndex(report => report.report_id === pair.left_report_id);
          const right = event.reports.findIndex(report => report.report_id === pair.right_report_id);
          return <section className="ef-pair" key={`${pair.left_report_id}-${pair.right_report_id}-${index}`} aria-label={`Report pair ${index + 1}`}><h4><GitBranch size={16} aria-hidden="true" />{left >= 0 ? `Report ${String(left + 1).padStart(2, "0")}` : "Report outside this page"}<span>↔</span>{right >= 0 ? `Report ${String(right + 1).padStart(2, "0")}` : "Report outside this page"}</h4><p className="ef-relationship-label">{relationshipLabel(pair)}</p><p className="ef-provenance"><code>{pair.left_report_id}</code> ↔ <code>{pair.right_report_id}</code></p><Score label="Same-event probability" value={pair.same_event_probability} scored={pair.status === "scored"} /><Score label="Duplicate probability" value={pair.duplicate_probability} scored={pair.status === "scored"} /><Provenance score={pair} /></section>;
        })}</div> : <p className="ef-empty-inline">No stored pair judgments for this event. A single report is not independent verification.</p>}
        <footer className="ef-record">Event <code>{event.event_id}</code> · First recorded <Timestamp value={event.first_recorded_at} /></footer>
      </div>
    </details>
  </article>;
}

export function EngineUsage({ usage }: { usage: EventFlowResponse["usage"] }) {
  const disclosure = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const openFromLink = () => { if (window.location.hash === "#engine-usage" && disclosure.current) disclosure.current.open = true; };
    openFromLink();
    window.addEventListener("hashchange", openFromLink);
    return () => window.removeEventListener("hashchange", openFromLink);
  }, []);
  const available = usage?.status === "available";
  const partial = available && usage.days.some(day => day.unknown_cost_requests > 0);
  return <details className="ef-usage" id="engine-usage" ref={disclosure}>
    <summary><span><strong>Day-by-day engine usage</strong><small>UTC · Background + manual TypeSafe calls</small></span><span className="ef-usage-summary">{!available ? "Usage not available" : partial ? "Partial estimates" : `${usage.days.length} recorded ${usage.days.length === 1 ? "day" : "days"}`}<ChevronDown size={17} aria-hidden="true" /></span></summary>
    <div className="ef-usage-body">
      {!available ? <p className="ef-usage-unavailable">Daily usage is not available in this snapshot. Missing tracking is not zero spend.</p> : <>
        <p className="ef-usage-scope">All Rarebird TypeSafe calls, across topics: background events and the manual engine. Event filters and pagination do not narrow these totals.</p>
        <p>Tracking started: {usage.tracking_started_at ? <Timestamp value={usage.tracking_started_at} /> : "Not recorded"}. Earlier usage and other apps/account charges are not included.</p>
        {usage.days.length ? <div className="ef-usage-table-wrap" role="region" aria-label="Daily engine usage table" tabIndex={0}><table className="ef-usage-table">
          <caption>Recorded daily usage · UTC. Estimates are known priced subtotals, not billed amounts.</caption>
          <thead><tr><th scope="col">UTC day</th><th scope="col">Requests</th><th scope="col">Tokens</th><th scope="col">Estimated USD</th><th scope="col">Unknown-cost attempts</th></tr></thead>
          <tbody>{usage.days.map(day => <tr key={day.day}>
            <th scope="row"><time dateTime={day.day}>{day.day}</time></th>
            <td><strong>{day.requests.toLocaleString("en-US")}</strong><span>{day.event_requests.toLocaleString("en-US")} background · {day.manual_requests.toLocaleString("en-US")} manual</span><span>{day.succeeded} succeeded · {day.failed} failed · {day.pending} pending</span></td>
            <td><span>In <strong>{day.input_tokens.toLocaleString("en-US")}</strong></span><span>Out <strong>{day.output_tokens.toLocaleString("en-US")}</strong></span></td>
            <td><strong className="ef-usage-cost">{estimatedUsd(day.estimated_cost_usd)}{day.unknown_cost_requests > 0 && day.estimated_cost_usd !== null && <span> + unknown</span>}</strong>{day.unknown_cost_requests > 0 && <span className="ef-usage-partial">Partial · not a total</span>}</td>
            <td><strong>{day.unknown_cost_requests.toLocaleString("en-US")}</strong>{day.unknown_cost_requests > 0 && <span>Cost not known</span>}</td>
          </tr>)}</tbody>
        </table></div> : <p className="ef-usage-unavailable">No recorded daily usage yet. Earlier days have not been reconstructed.</p>}
        <div className="ef-usage-notes"><p>Estimates use measured tokens and a rate snapshot saved per request, not the provider invoice. Failed or pending requests may still incur charges; unknown costs are not zero.</p><p><a href="https://docs.typesafe.ai/models" target="_blank" rel="noreferrer">Official TypeSafe pricing <ArrowUpRight size={12} aria-hidden="true" /></a> · checked {usage.pricing_checked_at}. Published jev-1.14.0 / jev-1.13.0 rates: $0.042 per million input tokens; output tokens free. These rates are not assumed for other models.</p></div>
      </>}
    </div>
  </details>;
}

export default function EventFlow({ initialBeat = "" }: { initialBeat?: string }) {
  const [topic, setTopic] = useState({ id: initialBeat, label: initialBeat });
  const [snapshot, setSnapshot] = useState<EventFlowResponse | null>(null);
  const [events, setEvents] = useState<FlowEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [request, setRequest] = useState({ revision: 0, before: "" });
  const sequence = useRef(0);
  function chooseTopic(id: string, label: string) {
    if (id === topic.id) return;
    setTopic({ id, label }); setSnapshot(null); setEvents([]); setError(null); setLoading(true); setRequest(previous => ({ revision: previous.revision + 1, before: "" }));
    const url = new URL(window.location.href); if (id) url.searchParams.set("topic", id); else url.searchParams.delete("topic"); window.history.replaceState(null, "", url);
  }
  useEffect(() => {
    const controller = new AbortController();
    const current = ++sequence.current;
    setLoading(true); setError(null);
    const params = new URLSearchParams({ limit: "20" });
    if (topic.id) params.set("beat_id", topic.id);
    if (request.before) params.set("before", request.before);
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    void fetch(`${API_BASE}/v2/events?${params}`, { signal: controller.signal, cache: "no-store" }).then(async response => {
      if (!response.ok) throw new Error(`Read failed (${response.status})`);
      const parsed = EventFlowResponseSchema.safeParse(await response.json());
      if (!parsed.success) throw new Error("Invalid event response");
      const data = parsed.data;
      if (current !== sequence.current) return;
      setSnapshot(data); setEvents(previous => request.before ? mergeEvents(previous, data.events) : data.events);
    }).catch(() => { if (current === sequence.current) setError("The event read could not be completed. No model call was made. Try again when the service is available."); }).finally(() => { window.clearTimeout(timeout); if (current === sequence.current) setLoading(false); });
    return () => { sequence.current++; controller.abort(); window.clearTimeout(timeout); };
  }, [topic.id, request]);
  useEffect(() => {
    if (!autoRefresh || request.before) return;
    const timer = window.setInterval(() => {
      if (!document.hidden && !loading) setRequest(previous => ({ revision: previous.revision + 1, before: "" }));
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [autoRefresh, request.before, loading]);
  const topics = [...new Map(events.flatMap(eventTopics).map(item => [item.beat_id, item])).values()];
  const processing = snapshot?.processing;
  return <div className="ef-workspace">
    <header className="ef-heading"><div><span className="ef-eyebrow">Rarebird / Evidence in motion</span><h1>Follow the event.<br /><span>Not the noise.</span></h1><p>One development, connected across topics. Trace original reporting, inspect TypeSafe probabilities, and keep uncertainty in view.</p></div><div className="ef-heading-aside"><span className="ef-read-label"><span />Persisted evidence · Read only</span><button className="ef-button" type="button" disabled={loading} onClick={() => setRequest(previous => ({ revision: previous.revision + 1, before: "" }))}><RefreshCw size={15} aria-hidden="true" />{loading ? "Reading events…" : "Refresh events"}</button><label className="ef-auto-refresh"><input type="checkbox" checked={autoRefresh} onChange={event => setAutoRefresh(event.target.checked)} />Auto-refresh reads every minute</label><small>{autoRefresh && request.before ? "Auto-refresh paused while reading earlier events." : "No model calls on page load or refresh."}</small></div></header>
    <div className="ef-pipeline" aria-label="How the event flow works"><span><i>01</i>Original feeds</span><ArrowRight aria-hidden="true" /><span><i>02</i>TypeSafe judgments</span><ArrowRight aria-hidden="true" /><span><i>03</i>Connected events</span><small>Probabilities, not verified truth</small></div>
    <div className="ef-layout"><aside className="ef-sidebar" aria-label="Snapshot metadata and processing"><section className="ef-meta"><div className="ef-sidebar-title"><Activity size={16} aria-hidden="true" /><h2>Snapshot</h2></div>{topic.id ? <div className="ef-meta-filter"><span>Filtered topic</span><strong>{topics.find(item => item.beat_id === topic.id)?.label ?? topic.label}</strong><button type="button" onClick={() => chooseTopic("", "")}>Show all topics</button></div> : <p>Reading across all loaded topics.</p>}<dl><div><dt>Coverage</dt><dd>{snapshot ? eventStatusText[snapshot.status] : "Awaiting snapshot"}</dd></div><div><dt>Snapshot time</dt><dd><Timestamp value={snapshot?.generated_at} /></dd></div><div><dt>Events loaded</dt><dd>{events.length}</dd></div><div><dt>Latest page</dt><dd>{snapshot ? `${snapshot.coverage.reports_returned} reports · ${snapshot.coverage.scored_mappings} scored · ${snapshot.coverage.pending_mappings} pending · ${snapshot.coverage.failed_mappings} failed` : "No snapshot"}</dd></div><div><dt>Processing backlog</dt><dd>{snapshot?.coverage.queued_reports !== undefined ? `${snapshot.coverage.queued_reports} reports · ${snapshot.coverage.queued_jobs ?? "unknown"} jobs` : "Not supplied"}</dd></div><div><dt>Latest source</dt><dd><Timestamp value={snapshot?.coverage.latest_source_at} /></dd></div><div><dt>Source cursor</dt><dd><code>{snapshot?.coverage.source_cursor ?? "Not supplied"}</code></dd></div></dl><small>Topic chips filter retrieval candidates, not verified mappings. Counts describe the loaded page, not total catalog coverage.</small></section>
      <section className="ef-processing"><span className="ef-eyebrow">Processing</span><h2>{!processing ? "Awaiting status" : !processing.enabled ? "Not enabled" : processing.status === "running" ? "Processing bounded batches" : processing.status === "budget_exhausted" ? "Processing budget or rate limit reached" : processing.status === "failed" ? "Processing interrupted" : processing.status === "disabled" ? "Processing disabled" : "Between batches"}</h2><p>{processing?.reason ?? "This page reads stored results. It does not start background processing or spend TypeSafe credits."}</p>{processing && <dl><div><dt>Last successful run</dt><dd><Timestamp value={processing.last_success_at} /></dd></div><div><dt>Processor model</dt><dd>{processing.model ?? "Not configured"}</dd></div><div><dt>Daily question cap</dt><dd>{dailyQuestionLimit(processing.daily_question_cap)}</dd></div><div><dt>Daily spend cap</dt><dd>{processing.daily_usd_cap == null ? "No daily limit" : `${estimatedUsd(processing.daily_usd_cap)} estimated USD`}</dd></div><div><dt>Reserved today</dt><dd>{processing.questions_reserved_today ?? "Not supplied"}</dd></div></dl>}<a className="ef-usage-jump" href="#engine-usage" onClick={() => { const panel = document.getElementById("engine-usage"); if (panel instanceof HTMLDetailsElement) panel.open = true; }}>Day-by-day engine usage <ArrowDown size={14} aria-hidden="true" /></a><Link href="/app/engine">Manual engine & diagnostics <ArrowUpRight size={14} aria-hidden="true" /></Link></section>
    </aside>
    <section className="ef-stream" aria-labelledby="event-stream-title" aria-busy={loading}><header className="ef-stream-heading"><div><span className="ef-eyebrow">The event flow</span><h2 id="event-stream-title">{topic.id ? topics.find(item => item.beat_id === topic.id)?.label ?? topic.label : "Across topics"}</h2></div><span>{events.length} loaded {events.length === 1 ? "event" : "events"}</span></header>
      <div className="ef-snapshot" role="status">{loading ? "Reading persisted events…" : error ? "Read interrupted" : snapshot ? eventStatusText[snapshot.status] : "No snapshot"}{snapshot && <span>Snapshot <Timestamp value={snapshot.generated_at} /></span>}</div>
      {error && <div className="ef-notice" role="alert"><h3>{events.length ? "Showing the previous snapshot" : "Events are temporarily unavailable"}</h3><p>{error}</p><button type="button" className="ef-button" onClick={() => setRequest(previous => ({ ...previous, revision: previous.revision + 1 }))}>Retry read</button></div>}
      {!loading && !error && !events.length && <div className="ef-empty"><Layers3 size={30} strokeWidth={1.2} aria-hidden="true" /><h3>{snapshot?.status === "not_configured" ? "The flow is not configured yet." : snapshot?.status === "pending" ? "Reporting is waiting for judgments." : snapshot?.status === "unavailable" ? "Stored events are unavailable." : "No stored events in this view."}</h3><p>{snapshot?.status === "not_configured" ? "An operator must enable background processing and provide a TypeSafe key before scored events can arrive. Opening this page does not enable it." : "An empty snapshot does not mean nothing happened. Collection and scoring coverage may be incomplete."}</p><Link href="/app/engine">Inspect raw feeds in the engine <ArrowRight size={15} aria-hidden="true" /></Link></div>}
      <div className="ef-event-list">{events.map(event => <EventCard key={event.event_id} event={event} onTopic={chooseTopic} />)}</div>
      {snapshot?.pagination.has_more && snapshot.pagination.next_before && <button className="ef-button ef-load" type="button" disabled={loading} onClick={() => setRequest(previous => ({ revision: previous.revision + 1, before: snapshot.pagination.next_before! }))}><ArrowDown size={15} aria-hidden="true" />Read earlier events</button>}
      {(snapshot || !loading) && <EngineUsage usage={snapshot?.usage} />}
      {snapshot && <footer className="ef-coverage"><h3>What this snapshot covers</h3><p>Latest page: {snapshot.coverage.events_returned} events · {snapshot.coverage.reports_returned} reports · {snapshot.coverage.scored_mappings} scored mappings · {snapshot.coverage.pending_mappings} pending · {snapshot.coverage.failed_mappings} failed.</p><p>Latest source <Timestamp value={snapshot.coverage.latest_source_at} />. Bounded persisted candidates, not exhaustive market coverage.</p>{snapshot.coverage.queued_reports !== undefined && <p>Global processing backlog: {snapshot.coverage.queued_reports} reports · {snapshot.coverage.queued_jobs ?? "unknown"} jobs. These reports may not appear as event groups yet; backlog is not topic-filtered.</p>}<ul>{snapshot.limitations.map((limitation, index) => <li key={index}>{limitation}</li>)}</ul></footer>}
      <p className="ef-disclaimer">TypeSafe probabilities describe semantic relationships, not price forecasts, factual verification or calibrated confidence. Same-event and duplicate judgments are distinct. No source rewrites, notifications or trades.</p>
    </section></div>
  </div>;
}

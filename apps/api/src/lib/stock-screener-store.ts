import { randomUUID } from "node:crypto";
import { db, hasDatabaseEnv, type Sql } from "@rarebird/db";
import { STOCK_SCREENER_POLICY, STOCK_SCREENER_UNIVERSE, STOCK_UNIVERSE_SNAPSHOT, StockScreenerQuerySchema,
  type StockAlert, type StockBar, type StockFrame, type StockReadinessCode, type StockScreenEvent, type StockScreenResult, type StockScreenerFeed } from "@rarebird/contracts";
import { evolveStockAlert, screenStock, settleStockOutcomes } from "./stock-screener-engine.js";
import { fetchStockFrame, stockFeedConfig, type StockFetchWatermarks } from "./stock-screener-provider.js";
import { STOCK_SCREENER_SCHEMA } from "./stock-screener-schema.js";
import { deliverStockEvents, stockWebhookConfig } from "./stock-screener-delivery.js";

const decode = <T>(v: unknown): T => (typeof v === "string" ? JSON.parse(v) : v) as T;
const json = (value: unknown) => JSON.parse(JSON.stringify(value));
const iso = (n: number) => new Date(n).toISOString();
const nextDue = (a: StockAlert) => a.outcomes.filter(o => o.status === "pending").map(o => o.due_at).sort()[0] ?? null;
type Snapshot = { at: string; mode: "scheduled" | "streaming"; session_open: boolean; coverage: StockScreenResult[]; bar_watermarks?: StockFetchWatermarks };
type Dependencies = { sql?: Sql; now?: () => number; frame?: StockFrame; fetchFrame?: typeof fetchStockFrame; deliver?: boolean };
const limitations = [
  "Catalog US equities, regular session only, versus SPY.",
  "A five-minute relative-strength screen with an intraday baseline; needs 66 aligned closed minutes after the open. Thresholds are experimental and are not calibrated return probabilities.",
  "IEX volume and quotes cover one exchange. SIP requires the appropriate market-data entitlement. Redistribution must follow your provider agreement.",
  "News is source-linked context known by detection time; it does not establish the cause of a price move.",
  "15/60-minute outcomes use observed bar closes and a frozen reference. The cost scenario subtracts 20 bp plus the entry spread; it is not a filled trade or a profit estimate.",
  "The event journal is retained for 7 days. Persist cursors and deduplicate event IDs. Webhook delivery is at least once and skips events older than five minutes.",
];
function coverageHold(reason_code: StockReadinessCode, reason: string): StockScreenResult[] {
  return STOCK_SCREENER_UNIVERSE.map(s => ({ ...s, state: "data_hold", reason_code, reason, baseline: null, metrics: null }));
}
function coverageFields(coverage: StockScreenResult[]) {
  const counts = { screened: 0, warming_up: 0, held: 0, with_measurement: 0 };
  for (const row of coverage) {
    counts[row.state === "data_hold" ? "held" : row.state === "warming_up" ? "warming_up" : "screened"]++;
    if (row.metrics) counts.with_measurement++;
  }
  return { coverage, coverage_counts: counts };
}
export function stockAlertWithoutPrediction(stored: StockAlert & { prediction?: unknown }): StockAlert {
  const { prediction: _retired, ...alert } = stored;
  return alert;
}
export function visibleStockAlert(stored: StockAlert, now: number): StockAlert {
  const alert = stockAlertWithoutPrediction(stored);
  if (alert.closed_at) return alert;
  if (now >= Date.parse(alert.expires_at)) return { ...alert, state: "expired", reason: "The setup lifetime has elapsed; waiting for the worker to record closure." };
  if (now >= Date.parse(alert.valid_until)) return { ...alert, state: "data_hold", reason: "The latest measurement is no longer current. Do not act on the old setup." };
  return alert;
}
function emptyFeed(now: number): StockScreenerFeed {
  const config = stockFeedConfig();
  return { generated_at: iso(now), policy: STOCK_SCREENER_POLICY, status: config.configured ? "warming_up" : "not_configured",
    message: config.configured ? "The stock feed is configured. Waiting for the first successful scan." : "Stock price feed is not connected yet. No stock setups have been measured.",
    benchmark: "SPY", universe_snapshot: STOCK_UNIVERSE_SNAPSHOT, source: { provider: "alpaca", feed: config.feed, coverage: config.coverage, mode: "scheduled", last_scan_at: null },
    delivery: { configured: stockWebhookConfig().configured, pending: 0, delivered: 0, failed: 0 }, universe: STOCK_SCREENER_UNIVERSE,
    ...coverageFields(config.configured ? coverageHold("awaiting_scan", "Waiting for the stock worker.") : coverageHold("not_configured", "Stock feed not connected.")), active: [], recent: [], events: [], next_cursor: "0", has_more: false,
    event_delivery: [],
    evaluation: { observed: 0, pending: 0, missing: 0, mean_cost_scenario_bps: null,
      cohort: { feed: config.feed, policy: STOCK_SCREENER_POLICY, horizon_minutes: 15, retention_days: 7,
        from: iso(now - 7 * 86400000), to: iso(now) },
    }, limitations };
}
/** Stored, side-effect-free read for the app and agents. Never fetches prices or starts a worker. */
export async function readStockScreener(input: unknown = {}, options: { sql?: Sql; now?: number } = {}): Promise<StockScreenerFeed> {
  const query = StockScreenerQuerySchema.parse(input), now = options.now ?? Date.now(), output = emptyFeed(now);
  output.next_cursor = query.after ?? "0";
  const unavailable = (message: string): StockScreenerFeed => ({ ...emptyFeed(now), next_cursor: query.after ?? "0",
    ...(stockFeedConfig().configured ? { status: "unavailable" as const, message, ...coverageFields(coverageHold("source_error", message)) } : {}) });
  if (!options.sql && !hasDatabaseEnv()) return unavailable("Stock storage is not connected. Screening is on hold.");
  try {
    const sql = options.sql ?? db(), params = [STOCK_SCREENER_POLICY, output.source.feed];
    const [workers, records, events, delivery, evaluation] = await Promise.all([
      sql.unsafe<Array<{ snapshot: unknown; last_error: string | null; last_scan_at?: Date | string | null }>>("select snapshot,last_error,last_scan_at from public.rarebird_stock_worker where id=$1", [output.source.feed]),
      sql.unsafe<Array<{ record: unknown }>>("with retained as (select * from public.rarebird_stock_alerts where policy=$1 and feed=$2 and ($3::text is null or id=$3) and created_at>=to_timestamp($4)-interval '7 days') select record from retained where closed_at is null or id in (select id from retained order by created_at desc,id limit 80) order by created_at desc,id", [...params, query.alert_id ?? null, now / 1000]),
      query.after !== undefined
        ? sql.unsafe<Array<{ payload: unknown }>>("select payload from public.rarebird_stock_events where policy=$1 and feed=$2 and sequence>$3::bigint and ($5::text is null or alert_id=$5) and recorded_at>=to_timestamp($6)-interval '7 days' order by sequence limit $4", [...params, query.after, query.limit + 1, query.alert_id ?? null, now / 1000])
        : sql.unsafe<Array<{ payload: unknown }>>("select payload from (select sequence,payload from public.rarebird_stock_events where policy=$1 and feed=$2 and ($4::text is null or alert_id=$4) and recorded_at>=to_timestamp($5)-interval '7 days' order by sequence desc limit $3) recent order by sequence", [...params, query.limit, query.alert_id ?? null, now / 1000]),
      sql.unsafe<Array<{ status: string; count: string }>>("select o.status,count(*)::text from public.rarebird_stock_outbox o join public.rarebird_stock_events e on e.id=o.event_id where e.policy=$1 and e.feed=$2 group by o.status", params),
      sql.unsafe<Array<{ status: string; count: string; mean: number | null }>>(`select outcome->>'status' as status,count(*)::text,
        avg((outcome->>'cost_scenario_bps')::double precision) as mean from public.rarebird_stock_alerts,
        jsonb_array_elements(record->'outcomes') outcome where policy=$1 and feed=$2 and created_at>=to_timestamp($3)-interval '7 days' and outcome->>'minutes'='15' group by outcome->>'status'`, [...params, now / 1000]),
    ]);
    const snapshot = workers[0]?.snapshot ? decode<Snapshot>(workers[0].snapshot) : null;
    if (snapshot) {
      const scanAt = workers[0]?.last_scan_at ? new Date(workers[0].last_scan_at).toISOString() : snapshot.at;
      output.source.last_scan_at = scanAt; output.source.mode = snapshot.mode;
      const fresh = now - Date.parse(scanAt) <= 90000 && Date.parse(scanAt) <= now + 5000;
      const failure = workers[0]?.last_error;
      if (!stockFeedConfig().configured) { /* A removed feed must not leave yesterday's scan looking live. */ }
      else if (!fresh || workers[0]?.last_error) {
        output.status = "data_hold"; output.message = !fresh
          ? "The latest stock screening scan is stale. Screening is on hold until fresh measurements arrive."
          : "Stock screening is on hold because current market data is unavailable.";
      } else if (!snapshot.session_open) { output.status = "market_closed"; output.message = "The US regular trading session is closed. Screening resumes during the next session."; }
      else if (snapshot.coverage.every(c => c.state === "warming_up")) { output.status = "warming_up"; output.message = "Collecting today’s baseline. Screening starts after 66 aligned trading minutes."; }
      else if (snapshot.coverage.every(c => c.state === "data_hold" || c.state === "warming_up")) { output.status = "data_hold"; output.message = "Waiting for complete, current stock and benchmark measurements."; }
      else { output.status = "monitoring"; output.message = `Screening ${STOCK_SCREENER_UNIVERSE.length} catalog equities. Check per-stock coverage before interpreting an empty result.`; }
      if (stockFeedConfig().configured) {
        // An all-held scan is a successful observation of individual holds. A provider failure is not.
        const rows = !fresh ? coverageHold("stale_market", "The last screening snapshot is stale.")
          : failure && failure !== "stock_measurements_unavailable" ? coverageHold("source_error", output.message)
          : snapshot.coverage.map(row => ({ ...row, reason_code: row.reason_code ?? "legacy_snapshot" as const, baseline: row.baseline ?? null }));
        Object.assign(output, coverageFields(rows));
        if (output.status === "monitoring") {
          const counts = output.coverage_counts!;
          output.message = `Screening ${counts.screened} of ${STOCK_SCREENER_UNIVERSE.length} catalog equities; ${counts.warming_up} warming up and ${counts.held} on hold. Coverage is limited to the configured market-data feed.`;
        }
      }
    }
    output.recent = records.map(r => visibleStockAlert(decode<StockAlert>(r.record), now))
      .map(a => output.status !== "monitoring" && a.state === "active" ? { ...a, state: "data_hold", reason: output.message } : a);
    output.active = output.recent.filter(a => !a.closed_at && a.state !== "expired").map(a => output.status !== "monitoring" && a.state === "active" ? { ...a, state: "data_hold", reason: output.message } : a);
    const page = events.map(e => { const event = decode<StockScreenEvent>(e.payload); return { ...event, alert: stockAlertWithoutPrediction(event.alert) }; });
    output.has_more = query.after !== undefined && page.length > query.limit;
    output.events = page.slice(0, query.limit);
    output.next_cursor = output.events.at(-1)?.sequence ?? output.next_cursor;
    if (output.events.length) {
      const receipts = await sql.unsafe<Array<{ event_id: string; status: "pending" | "delivered" | "failed" | "skipped"; attempts: number; delivered_at: Date | null }>>(
        "select event_id,status,attempts,delivered_at from public.rarebird_stock_outbox where event_id=any($1::text[])",
        [output.events.map(event => event.id)],
      );
      const byId = new Map(receipts.map(receipt => [receipt.event_id, receipt]));
      output.event_delivery = output.events.map(event => {
        const receipt = byId.get(event.id);
        return { event_id: event.id, status: receipt?.status ?? "not_queued", attempts: receipt?.attempts ?? 0,
          delivered_at: receipt?.delivered_at ? new Date(receipt.delivered_at).toISOString() : null };
      });
    }
    for (const row of delivery) if (row.status === "pending" || row.status === "delivered" || row.status === "failed" || row.status === "skipped") output.delivery[row.status] = Number(row.count);
    for (const row of evaluation) {
      if (row.status === "observed" || row.status === "pending" || row.status === "missing") output.evaluation[row.status] = Number(row.count);
      if (row.status === "observed" && Number(row.count) >= 20) output.evaluation.mean_cost_scenario_bps = row.mean;
    }
    return output;
  } catch (error) {
    if ((error as { code?: string }).code !== "42P01") console.warn("stock screener read unavailable");
    return unavailable("The stock worker has not established readable storage. Screening is on hold.");
  }
}
async function saveAlert(sql: Sql, alert: StockAlert) {
  await sql.unsafe("insert into public.rarebird_stock_alerts(id,policy,feed,symbol,created_at,closed_at,next_due_at,record) values($1,$2,$3,$4,$5,$6,$7,$8::jsonb) on conflict(id) do update set closed_at=excluded.closed_at,next_due_at=excluded.next_due_at,record=excluded.record", [alert.id, alert.policy, alert.feed, alert.symbol, alert.created_at, alert.closed_at, nextDue(alert), json(alert)]);
}

async function appendEvent(sql: Sql, alert: StockAlert, type: StockScreenEvent["type"], now: number) {
  const event: StockScreenEvent = { id: `${alert.id}:${alert.version}`, sequence: "0", type, recorded_at: iso(now), alert };
  const inserted = await sql.unsafe<Array<{ sequence: string }>>(
    "insert into public.rarebird_stock_events(id,alert_id,version,policy,feed,recorded_at,payload) values($1,$2,$3,$4,$5,$6,$7::jsonb) on conflict(alert_id,version) do nothing returning sequence::text",
    [event.id, alert.id, alert.version, alert.policy, alert.feed, event.recorded_at, json(event)],
  );
  if (!inserted[0]) return 0;
  event.sequence = inserted[0].sequence;
  await sql.unsafe("update public.rarebird_stock_events set payload=$2::jsonb where id=$1", [event.id, json(event)]);
  const webhook = stockWebhookConfig();
  if (webhook.configured) await sql.unsafe(
    "insert into public.rarebird_stock_outbox(event_id,destination_hash,next_attempt_at) values($1,$2,$3) on conflict do nothing",
    [event.id, webhook.destination_hash, iso(now)],
  );
  return 1;
}

// Runtime bootstrap remains for existing local/dev workers; public reads never run DDL.
// Cache per connection handle, including concurrent calls, but retry a failed initialization.
const schemaReady = new WeakMap<Sql, Promise<void>>();
async function ensureStockSchema(sql: Sql) {
  let ready = schemaReady.get(sql);
  if (!ready) {
    ready = sql.begin(async tx => { await tx.unsafe("select pg_advisory_xact_lock(hashtext('rarebird_stock_schema'))"); await tx.unsafe(STOCK_SCREENER_SCHEMA); }).then(() => {});
    schemaReady.set(sql, ready);
  }
  try { await ready; } catch (error) { if (schemaReady.get(sql) === ready) schemaReady.delete(sql); throw error; }
}
async function readFetchWatermarks(sql: Sql, feed: StockFrame["feed"], now: number): Promise<StockFetchWatermarks> {
  const rows = await sql.unsafe<Array<{ symbol: string; first: number; latest: number; missing: number | null }>>(`
    with minutes as (
      select symbol,started_at,lag(started_at) over(partition by symbol order by started_at) as previous
      from public.rarebird_stock_bars where feed=$1 and started_at>=to_timestamp($2)-interval '100 minutes'
    ) select symbol,extract(epoch from min(started_at))*1000 as first,extract(epoch from max(started_at))*1000 as latest,
      min(case when started_at>previous+interval '1 minute' then extract(epoch from previous+interval '1 minute')*1000 end) as missing
    from minutes group by symbol`, [feed, now / 1000]);
  return { feed, symbols: Object.fromEntries(rows.map(row => [row.symbol, { first: Number(row.first), latest: Number(row.latest), missing: row.missing === null ? null : Number(row.missing) }])) };
}
function frameFetchWatermarks(frame: StockFrame, now: number): StockFetchWatermarks {
  const symbols: StockFetchWatermarks["symbols"] = {};
  for (const asset of Object.values(frame.instruments)) {
    const times = asset.bars.map(bar => bar.time).filter(time => time >= now - 100 * 60000 && time + 60000 <= now).sort((a, b) => a - b);
    if (!times.length) continue;
    const gap = times.findIndex((time, i) => i > 0 && time > times[i - 1]! + 60000);
    symbols[asset.symbol] = { first: times[0]!, latest: times.at(-1)!, missing: gap < 0 ? null : times[gap - 1]! + 60000 };
  }
  return { feed: frame.feed, symbols };
}
type StoredBar = { symbol: string; bar: StockBar; observed_at: Date };
type BarWindow = { feed: StockFrame["feed"]; version: string; symbols: string; floor: number; bars: StoredBar[] };
// One bounded immutable window per pooled handle. A durable version, not a TTL,
// decides reuse: other workers, cold starts and clock rewinds force a DB reload.
const barWindows = new WeakMap<Sql, BarWindow>();
async function persistFrame(sql: Sql, frame: StockFrame, now: number, dueOutcomes: boolean, cached?: BarWindow, version?: string) {
  // Preserve final-close outcome measurements, but clock-only idle scans need no minute-bar IO.
  if (!frame.session_open && !dueOutcomes && Object.values(frame.instruments).every(asset => !asset.bars.length)) return;
  const symbols = Object.keys(frame.instruments).sort().join(","), floor = now - 100 * 60000;
  const reusable = version !== undefined && cached?.version === version && cached.feed === frame.feed && cached.symbols === symbols && cached.floor <= floor;
  const packed = reusable ? [] : await sql.unsafe<Array<{ symbol: string; bars: unknown }>>(
    `select symbol,json_agg(json_build_array(bar->'time',bar->'open',bar->'high',bar->'low',bar->'close',bar->'volume',
      extract(epoch from observed_at)*1000) order by started_at) as bars
    from public.rarebird_stock_bars where feed=$1 and symbol=any($2::text[]) and started_at>=to_timestamp($3)-interval '100 minutes'
    group by symbol`, [frame.feed, Object.keys(frame.instruments), now / 1000],
  );
  const stored = reusable ? cached.bars.filter(row => row.bar.time >= floor) : packed.flatMap(row => decode<Array<[number, number, number, number, number, number, number]>>(row.bars)
    .map(([time, open, high, low, close, volume, observed]) => ({ symbol: row.symbol,
      bar: { time, open, high, low, close, volume } satisfies StockBar, observed_at: new Date(observed) })));
  const known = new Set(stored.map(row => `${row.symbol}:${decode<StockBar>(row.bar).time}`));
  const rows = Object.values(frame.instruments).flatMap(asset => asset.bars
    .filter(bar => {
      const key = `${asset.symbol}:${bar.time}`;
      if (!(bar.time + 60000 <= now && bar.time > now - 100 * 60000) || known.has(key)) return false;
      known.add(key); return true;
    }).map(bar => ({ symbol: asset.symbol, time: bar.time, observed_at: bar.observed_at ?? now, bar })));
  if (rows.length) await sql.unsafe(`insert into public.rarebird_stock_bars(feed,symbol,started_at,observed_at,bar)
    select $1,b.symbol,to_timestamp(b.time/1000),to_timestamp(b.observed_at/1000),b.bar
    from jsonb_to_recordset($2::jsonb) as b(symbol text,time double precision,observed_at double precision,bar jsonb)
    on conflict(feed,symbol,started_at) do nothing`, [frame.feed, json(rows)]);
  for (const asset of Object.values(frame.instruments)) asset.bars = [];
  for (const row of stored) frame.instruments[row.symbol]!.bars.push({ ...decode<StockBar>(row.bar), observed_at: new Date(row.observed_at).getTime() });
  for (const row of rows) frame.instruments[row.symbol]!.bars.push({ ...row.bar, observed_at: row.observed_at });
  const bars = [...stored, ...rows.map(row => ({ symbol: row.symbol, bar: { ...row.bar }, observed_at: new Date(row.observed_at) }))];
  // Oversized windows still work via the compact SQL read; memory is bounded.
  return bars.length <= 180_000 ? { feed: frame.feed, symbols, floor, bars } : undefined;
}
/** Explicit scheduled/stream worker, leased across processes. No LLM calls or trade endpoints. */
export async function runStockScreener(options: Dependencies = {}) {
  const config = stockFeedConfig();
  if (!config.configured && !options.frame && !options.fetchFrame) return { status: "not_configured", alerts: 0, events: 0 };
  if (!options.sql && !hasDatabaseEnv()) return { status: "storage_not_configured", alerts: 0, events: 0 };
  const sql = options.sql ?? db(), clock = options.now ?? Date.now, token = randomUUID(), started = clock(), feed = options.frame?.feed ?? config.feed;
  await ensureStockSchema(sql);
  const lease = await sql.unsafe<Array<{ id: string; bar_watermarks: unknown; bar_version?: string | number }>>(`insert into public.rarebird_stock_worker(id,lease_token,lease_until) values($1,$2,to_timestamp($3)+interval '90 seconds')
    on conflict(id) do update set lease_token=excluded.lease_token,lease_until=excluded.lease_until
    where (rarebird_stock_worker.lease_until is null or rarebird_stock_worker.lease_until<to_timestamp($3))
      and ($4::boolean or rarebird_stock_worker.snapshot->>'mode' is distinct from 'streaming' or rarebird_stock_worker.last_error is not null or rarebird_stock_worker.last_scan_at<to_timestamp($3)-interval '90 seconds') returning id,snapshot->'bar_watermarks' as bar_watermarks,bar_version`, [feed, token, started / 1000, options.frame?.mode === "streaming"]);
  if (!lease.length) return { status: "leased", alerts: 0, events: 0 };
  const persistedWatermarks = lease[0]!.bar_watermarks ? decode<StockFetchWatermarks>(lease[0]!.bar_watermarks) : undefined;
  let frame: StockFrame | null = null, error: string | null = null;
  try { frame = structuredClone(options.frame ?? await (options.fetchFrame
    ? options.fetchFrame(started)
    : fetchStockFrame(started, undefined, undefined, async () => persistedWatermarks ?? await readFetchWatermarks(sql, feed, started)))); }
  catch (e) { error = e instanceof Error && /^stock_[a-z_]+$/.test(e.message) ? e.message : "stock_feed_unavailable"; }
  const now = clock();
  let events = 0, alerts = 0, released = false;
  let nextWindow: Omit<BarWindow, "version"> | undefined, committedVersion: string | undefined;
  try {
    await sql.begin(async tx => {
      const owner = await tx.unsafe<Array<{ lease_token: string }>>("select lease_token from public.rarebird_stock_worker where id=$1 for update", [feed]);
      if (owner[0]?.lease_token !== token) throw new Error("stock_lease_lost");
      if (frame && frame.feed !== feed) throw new Error("stock_feed_changed");
      const pending = await tx.unsafe<Array<{ record: unknown }>>("select record from public.rarebird_stock_alerts where policy=$1 and feed=$2 and next_due_at<=to_timestamp($3) order by next_due_at limit 5000", [STOCK_SCREENER_POLICY, feed, now / 1000]);
      if (frame) nextWindow = await persistFrame(tx as unknown as Sql, frame, now, pending.length > 0, barWindows.get(sql),
        lease[0]?.bar_version === undefined ? undefined : String(lease[0].bar_version));
      const coverage = frame ? STOCK_SCREENER_UNIVERSE.map(s => screenStock(frame!, s.symbol, now)) : coverageHold("source_error", "The US-share feed is unavailable; the setup is on hold.");
      for (const row of pending) {
        let record = decode<StockAlert>(row.record);
        const before = record.outcomes.map(outcome => outcome.status).join(",");
        if (frame) record = settleStockOutcomes(record, frame, now);
        record.outcomes = record.outcomes.map(o => o.status === "pending" && now > Date.parse(o.due_at) + 120000 ? { ...o, status: "missing" } : o);
        const measured = before !== record.outcomes.map(outcome => outcome.status).join(",");
        if (measured) record = { ...record, version: record.version + 1, updated_at: iso(now), last_event_at: iso(now) };
        if (measured) {
          await saveAlert(tx as unknown as Sql, record);
          events += await appendEvent(tx as unknown as Sql, record, "measured", now);
        }
      }
      const latest = await tx.unsafe<Array<{ record: unknown }>>("select distinct on (symbol) record from public.rarebird_stock_alerts where policy=$1 and feed=$2 order by symbol,created_at desc", [STOCK_SCREENER_POLICY, feed]);
      const previousBySymbol = new Map(latest.map(row => { const alert = decode<StockAlert>(row.record); return [alert.symbol, alert]; }));
      const currentSymbols = new Set(coverage.map(stock => stock.symbol));
      const lifecycle = [...coverage, ...Array.from(previousBySymbol.values()).filter(alert => !alert.closed_at && !currentSymbols.has(alert.symbol))
        .map(alert => ({ symbol: alert.symbol, label: alert.label, beat_id: alert.beat_id, state: "data_hold" as const, reason: "This stock is outside the current universe.", metrics: null }))];
      for (const screen of lifecycle) {
        const evolved = evolveStockAlert(previousBySymbol.get(screen.symbol) ?? null, screen, now, feed, `stock_${randomUUID()}`);
        if (!evolved.alert) continue;
        const alert = evolved.alert;
        if (evolved.type === "created") {
          // Context was already in Rarebird before this decision. It is not a causal label.
          const evidence = await tx.savepoint(async evidenceTx => evidenceTx.unsafe<Array<{ title: string; url: string; source: string; published_at: Date; first_indexed_at: Date }>>("select title,url,source,published_at,first_indexed_at from public.news_articles where beat_id=$1 and published_at<=to_timestamp($2) and first_indexed_at<=to_timestamp($2) and published_at>to_timestamp($2)-interval '24 hours' and url ~ '^https?://' order by published_at desc limit 3", [alert.beat_id, now / 1000])).catch(() => []);
          alert.evidence = evidence.map(e => ({ title: e.title, url: e.url, source: e.source, published_at: new Date(e.published_at).toISOString(), known_at: new Date(e.first_indexed_at).toISOString() }));
          alerts++;
        }
        if (JSON.stringify(alert) !== JSON.stringify(previousBySymbol.get(screen.symbol))) await saveAlert(tx as unknown as Sql, alert);
        if (evolved.type) events += await appendEvent(tx as unknown as Sql, alert, evolved.type, now);
      }
      // A disconnected streaming process must allow the scheduled REST fallback to take over.
      const bar_watermarks = frame && (frame.session_open || Object.values(frame.instruments).some(asset => asset.bars.length))
        ? frameFetchWatermarks(frame, now) : persistedWatermarks;
      const snapshot: Snapshot = { at: iso(now), mode: frame?.mode ?? "scheduled", session_open: frame?.session_open ?? true, coverage, bar_watermarks };
      if (!error && coverage.every(c => c.state === "data_hold") && frame?.session_open) error = "stock_measurements_unavailable";
      // Heartbeat freshness is separate from the large coverage payload: unchanged closed/held scans
      // keep their existing JSONB value rather than repeatedly replacing it just to advance `at`.
      const committed = await tx.unsafe<Array<{ bar_version: string | number }>>(`update public.rarebird_stock_worker set snapshot=case
        when snapshot-'at' is not distinct from $3::jsonb-'at' then snapshot else $3::jsonb end,
        last_scan_at=$4,last_error=$5,lease_until=null,lease_token=null,bar_version=bar_version+1 where id=$1 and lease_token=$2 returning bar_version`, [feed, token, json(snapshot), iso(now), error]);
      committedVersion = committed[0] ? String(committed[0].bar_version) : undefined;
      // Bound storage, preserving the 7-day replay window and evaluation records.
      await tx.unsafe(`with bars as (delete from public.rarebird_stock_bars where started_at<to_timestamp($1)-interval '2 days'),
        events as (delete from public.rarebird_stock_events where recorded_at<to_timestamp($1)-interval '7 days'),
        alerts as (delete from public.rarebird_stock_alerts where created_at<to_timestamp($1)-interval '7 days' and closed_at is not null)
        select 1`, [now / 1000]);
    });
    // Publish only after the transaction (including bar inserts/cleanup) commits.
    if (nextWindow && committedVersion !== undefined) barWindows.set(sql, { ...nextWindow, version: committedVersion });
    else barWindows.delete(sql);
    released = true;
    if (options.deliver !== false) await deliverStockEvents(sql).catch(() => console.warn("stock notification delivery deferred"));
    return { status: error ? "data_hold" : "scanned", alerts, events };
  } finally {
    if (!released) await sql.unsafe("update public.rarebird_stock_worker set lease_until=null,lease_token=null where id=$1 and lease_token=$2", [feed, token]);
  }
}

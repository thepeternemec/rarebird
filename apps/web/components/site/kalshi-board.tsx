"use client";

import { ArrowUpRight, ChevronDown, ChevronRight, Radio, Square } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { pairedOdds } from "@/lib/paired-odds";
import type { KalshiFeed, KalshiMarket, PredictionMarket } from "@/lib/prediction-evidence";
import { startVisiblePolling } from "@/lib/visible-polling";
import CompareOdds from "./compare-odds";
import { useLiveOdds } from "./use-live-odds";
import "./kalshi-board.css";

const pageSize = 4;
type View = "Matched" | "Crypto" | "Kalshi";
type CryptoQuote = NonNullable<KalshiFeed["crypto"]>[number];
const decimals = new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 });
const cents = (price: number) => decimals.format(price) + "¢";
const gapLabel = (gap: number) => (gap > 0 ? "+" : "") + decimals.format(gap) + " pp";
const utc = (value: string) => new Date(value).toISOString().slice(11, 16) + " UTC";

function timeRange(stamps: string[]) {
  if (!stamps.length) return "";
  const sorted = stamps.sort();
  const first = utc(sorted[0]!), last = utc(sorted.at(-1)!);
  return first === last ? first : first.slice(0, 5) + "–" + last;
}

function topicFor({ event_ticker }: KalshiMarket) {
  switch (event_ticker.split("-")[0]) {
    case "KXFEDDECISION": return "Fed decisions";
    case "KXBTCD": return "Bitcoin";
    case "KXNBA": return "NBA champion";
    case "KXPRESNOMD": return "Democratic nominee";
    case "KXPRESNOMR": return "Republican nominee";
    default: return "Other";
  }
}

function isCurrent(row: KalshiMarket, now: number) {
  return Date.parse(row.observed_at) <= now && Date.parse(row.valid_until) > now && Date.parse(row.close_time) > now
    && row.yes_bid > 0 && row.yes_bid < row.yes_ask && row.yes_ask < 100
    && /^https:\/\/(?:www\.)?kalshi\.com\//i.test(row.href);
}

const timestamp = (value: unknown) => typeof value === "string" && value.endsWith("Z") ? Date.parse(value) : NaN;
const minute = 60_000;
// Deployments publish at different seconds. Anchor the grace period to publication, not fetch completion.
const pollAfterPublication = minute + 5_000;
type CryptoSnapshot = { at: number; rows: ReturnType<typeof currentCrypto> };

function useMinuteCrypto(data: KalshiFeed, active: boolean) {
  const [snapshot, setSnapshot] = useState<CryptoSnapshot | null>(null);
  const due = useRef(0);
  const enabled = data.crypto_minute === true;
  // The full board and the minute endpoint can complete out of order.
  function accept(at: number, rows: CryptoQuote[] | undefined) {
    const now = Date.now();
    if (!(at <= now && now - at < 90_000) || !Array.isArray(rows)) return;
    const valid = currentCrypto(rows, at, true);
    if (rows.length && !valid.some(row => row.deadline > now)) return;
    setSnapshot(previous => previous && previous.at >= at ? previous : { at, rows: valid });
    due.current = Math.max(due.current, at + pollAfterPublication);
  }
  useEffect(() => {
    if (enabled) accept(timestamp(data.crypto_generated_at), data.crypto);
    else { setSnapshot(null); due.current = 0; }
  }, [enabled, data]);
  useEffect(() => {
    if (!enabled || !active) return;
    return startVisiblePolling(async signal => {
      const now = Date.now();
      if (due.current > now) return due.current;
      try {
        const response = await fetch("/api/markets/crypto", { signal, credentials: "omit" });
        if (response.ok) {
          const body = await response.json();
          if (!signal.aborted) accept(timestamp(body?.generated_at), body?.crypto);
        }
      } catch { /* Keep only still-valid quotes until the next scheduled read. */ }
      // A repeated snapshot or failed read must not trigger an immediate retry.
      if (signal.aborted) return now + minute;
      if (due.current <= Date.now()) due.current = now + minute;
      return due.current;
    }, { intervalMs: pollAfterPublication, timeoutMs: 10_000 });
  }, [enabled, active]);
  // The parent clock only knows about the initial rows. Expire later quotes locally, even on a failed read.
  const [, updateClock] = useState(0);
  const now = Date.now();
  const rows = snapshot?.rows.filter(row => row.deadline > now) ?? [];
  const expiry = Math.min(...rows.map(row => row.deadline));
  useEffect(() => {
    if (!Number.isFinite(expiry)) return;
    const expire = () => updateClock(value => value + 1);
    const check = () => { if (!document.hidden && Date.now() >= expiry) expire(); };
    const timer = window.setTimeout(expire, Math.max(0, expiry - Date.now() + 1));
    document.addEventListener("visibilitychange", check);
    return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange", check); };
  }, [expiry]);
  return rows;
}

function currentCrypto(rows: CryptoQuote[], now: number, everyMinute: boolean) {
  const validAsk = (value: number) => Number.isFinite(value) && value > 0 && value < 100;
  return rows.flatMap(row => {
    if (!row || typeof row.symbol !== "string" || !/^[A-Z0-9]{2,12}$/.test(row.symbol)
      || !validAsk(row.poly_ask) || !validAsk(row.kalshi_ask)
      || !validAsk(row.poly_bid) || !validAsk(row.kalshi_bid)
      || row.poly_bid >= row.poly_ask || row.kalshi_bid >= row.kalshi_ask
      || typeof row.poly_href !== "string" || !/^https:\/\/(?:www\.)?polymarket\.com\//i.test(row.poly_href)
      || typeof row.kalshi_href !== "string" || !/^https:\/\/(?:www\.)?kalshi\.com\//i.test(row.kalshi_href)) return [];
    const open = timestamp(row.open_time), close = timestamp(row.close_time), observed = timestamp(row.observed_at);
    const deadline = Math.min(timestamp(row.valid_until), close, observed + (everyMinute ? 90_000 : 10 * minute));
    if (!(close - open === 15 * 60_000 && open <= observed && observed <= now && now < deadline)) return [];
    const gap = Math.round((row.poly_ask - row.kalshi_ask) * 10_000) / 10_000;
    const overlap = row.poly_bid <= row.kalshi_ask && row.kalshi_bid <= row.poly_ask;
    return [{ ...row, gap, overlap, deadline }];
  }).sort((a, b) => Number(a.overlap) - Number(b.overlap) || Math.abs(b.gap) - Math.abs(a.gap));
}

type CryptoRows = ReturnType<typeof currentCrypto>;

function LiveBooks({ start, rows }: { start: number; rows: CryptoRows }) {
  const { quotes, paired, status } = useLiveOdds(start, rows);
  return <>
    <p className="kb-note" role="status">{status}</p>
    {!!quotes.length && <table className="kb-ticks" aria-label="Live bids and asks">
      <thead><tr><th scope="col">Coin</th>
        {paired ? <><th scope="col">Up</th><th scope="col">Yes</th><th scope="col">Gap</th></>
          : <><th scope="col">Up bid</th><th scope="col">Up ask</th></>}
      </tr></thead>
      <tbody>{quotes.map(({ symbol, poly, kalshi, gap }) => {
        const overlap = poly && kalshi && poly.bid <= kalshi.ask && kalshi.bid <= poly.ask;
        return <tr key={symbol}>
          <th scope="row">{symbol}</th>
          {paired ? <>
            {[poly, kalshi].map((book, i) => <td key={i}>{book
              ? <><span className="sr-only">Ask </span>{cents(book.ask)}<small>Bid {cents(book.bid)}</small></> : "—"}</td>)}
            <td className={overlap ? undefined : "kb-gap"}>{gap === null ? "—"
              : <>{gapLabel(gap)}<small>{overlap ? "Overlap" : "Ask gap"}</small></>}</td>
          </> : <><td>{poly ? cents(poly.bid) : "—"}</td><td>{poly ? cents(poly.ask) : "—"}</td></>}
        </tr>;
      })}</tbody>
    </table>}
  </>;
}

function WatchLive({ rows }: { rows: CryptoRows }) {
  const [watching, setWatching] = useState(false);
  const first = rows[0];
  const snapshot = <div className="kb-caption">Minute snapshot{first && <small><time dateTime={first.observed_at}>
    {new Date(first.observed_at).toISOString().slice(11, 19)} UTC
  </time></small>}</div>;
  return <>
    <section className="kb-stream" aria-label="Live odds" data-active={watching}>
      <div className="kb-stream-head">
        {watching ? <div className="kb-caption">Live odds
          {first && <small>{utc(first.open_time).slice(0, 5)}–{utc(first.close_time)}</small>}
        </div> : snapshot}
        <button type="button" className="kb-watch" disabled={!first && !watching} onClick={() => setWatching(!watching)}>
          {watching ? <><Square size={13} aria-hidden="true" /> Stop live</> : <><Radio size={17} aria-hidden="true" /> Watch live</>}
        </button>
      </div>
      {watching && (first ? <LiveBooks key={first.open_time} start={timestamp(first.open_time)} rows={rows} />
        : <p className="kb-note">Live odds resume with the next verified snapshot.</p>)}
    </section>
    {watching && <div className="kb-stream-head">{snapshot}</div>}
  </>;
}

function CryptoPanel({ rows, everyMinute }: { rows: CryptoRows; everyMinute: boolean }) {
  const cadence = everyMinute ? "Checks for new odds every minute." : "Snapshots run every 10 minutes.";
  if (!rows.length) return <p className="kb-note">Waiting for quotes on the same coin in the same 15-minute window.
    {" "}{cadence}</p>;
  return <>
    <p className="kb-note">Gap is the Polymarket Up ask minus the Kalshi Yes ask in percentage points, before fees.
      Overlapping bid–ask ranges appear last. {cadence}</p>
    <p className="kb-note"><strong className="kb-rules">Rules differ</strong>{" "}
      Polymarket uses a 60-second Chainlink TWAP. Kalshi uses a 60-second CF Benchmarks average.
      Even for the same coin and window, these contracts can settle differently.</p>
    {rows.map(row =>
      <div key={row.symbol + row.open_time} className="kb-row kb-crypto" role="group" aria-label={row.symbol + " 15-minute odds"}>
        <span className="kb-question">{row.symbol}
          <small>{utc(row.open_time).slice(0, 5)}–{utc(row.close_time)}</small>
        </span>
        <a href={row.poly_href} target="_blank" rel="noopener noreferrer"
          aria-label={row.symbol + " on Polymarket, Up " + cents(row.poly_ask) + " ask, " + cents(row.poly_bid) + " bid"}>
          <small>Polymarket <ArrowUpRight size={13} aria-hidden="true" /></small>
          Up {cents(row.poly_ask)}
          <small>Bid {cents(row.poly_bid)}</small>
        </a>
        <a href={row.kalshi_href} target="_blank" rel="noopener noreferrer"
          aria-label={row.symbol + " on Kalshi, Yes " + cents(row.kalshi_ask) + " ask, " + cents(row.kalshi_bid) + " bid"}>
          <small>Kalshi <ArrowUpRight size={13} aria-hidden="true" /></small>
          Yes {cents(row.kalshi_ask)}
          <small>Bid {cents(row.kalshi_bid)}</small>
        </a>
        <span className="kb-gap"><small>{row.overlap ? "Books overlap" : "Ask gap"}</small>{gapLabel(row.gap)}</span>
      </div>)}
  </>;
}

export default function KalshiBoard({ data, markets, observedAt, now }: {
  data: KalshiFeed;
  markets: PredictionMarket[];
  observedAt: string | null;
  now: number;
}) {
  const id = useId();
  const [chosen, setChosen] = useState<View | null>(null);
  useEffect(() => {
    if (window.location.hash === "#crypto-15m") {
      setChosen("Crypto");
      document.getElementById("crypto-15m")?.scrollIntoView({ block: "start" });
    }
  }, []);
  const [filter, setFilter] = useState("");
  const [limit, setLimit] = useState(pageSize);
  const [selected, setSelected] = useState<{ market: PredictionMarket; observedAt: string } | null>(null);
  const current = data.status === "partial" && data.generated_at && Date.parse(data.generated_at) <= now
    && data.valid_until && Date.parse(data.valid_until) > now;
  const quotes = current ? data.markets.filter(row => isCurrent(row, now)) : [];
  const quoted = new Set(quotes.map(row => row.ticker));
  const pairs = observedAt && quotes.length ? markets.flatMap(market => {
    const pair = pairedOdds(market, observedAt, now);
    return pair && quoted.has(pair.kalshi.ticker) && isCurrent(pair.kalshi, now) ? [{ market, ...pair }] : [];
  }).sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap)) : [];
  const everyMinute = data.crypto_minute === true;
  const stream = everyMinute && data.crypto_stream === true;
  const legacy = !everyMinute && current && Array.isArray(data.crypto) ? currentCrypto(data.crypto, now, false) : null;
  const hasCrypto = everyMinute || !!legacy;
  const views: View[] = hasCrypto ? ["Matched", "Crypto", "Kalshi"] : ["Matched", "Kalshi"];
  const preferCrypto = hasCrypto && (!quotes.length || (everyMinute ? data.crypto?.length : legacy?.length));
  const active = chosen && views.includes(chosen) ? chosen : pairs.length ? "Matched"
    : preferCrypto ? "Crypto" : "Kalshi";
  const live = useMinuteCrypto(data, active === "Crypto");
  const crypto = everyMinute ? live : legacy;
  const counts = { Matched: pairs.length, Crypto: crypto?.length ?? 0, Kalshi: quotes.length };
  const rows = active === "Matched" ? pairs.map(pair => pair.kalshi) : active === "Kalshi" ? quotes : [];
  const topics = new Map<string, number>();
  for (const row of rows) {
    const name = topicFor(row);
    topics.set(name, (topics.get(name) ?? 0) + 1);
  }
  // An expired or missing topic must never hide the remaining quotes.
  const topic = topics.size > 1 && topics.has(filter) ? filter : "";
  const visible = (row: KalshiMarket) => !topic || topicFor(row) === topic;
  const kalshiTime = active !== "Crypto" && timeRange((rows.length ? rows : quotes).filter(visible).map(row => row.observed_at));
  const polyTime = timeRange(pairs.filter(pair => visible(pair.kalshi)).map(pair => pair.polyObservedAt));
  const count = topics.get(topic) ?? rows.length;
  const empty = data.status === "unavailable" ? "Kalshi quotes are unavailable."
    : data.status === "empty" ? "No two-sided Kalshi quotes in this snapshot."
    : current ? "No current two-sided Kalshi quotes in this snapshot."
    : "Kalshi quotes expired. Refresh for a new snapshot.";
  const noPairs = "No matching contracts in this snapshot.";
  function choose(view: View) {
    if (view !== active) setFilter("");
    if (view === "Crypto" || window.location.hash === "#crypto-15m") {
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search +
        (view === "Crypto" ? "#crypto-15m" : ""));
    }
    setChosen(view);
    setLimit(pageSize);
  }

  return <section className="kalshi-board" id="crypto-15m" aria-label="Kalshi and Polymarket">
    <div className="kb-head">
      <div>
        <h2>Kalshi and Polymarket</h2>
        {active === "Crypto" && !stream && crypto?.[0] && <p>Snapshot <time dateTime={crypto[0].observed_at}>
          {new Date(crypto[0].observed_at).toISOString().slice(11, 19)} UTC
        </time></p>}
        {kalshiTime && <p>Limited coverage · Kalshi {kalshiTime}
          {active === "Matched" && polyTime && " · Polymarket " + polyTime}
        </p>}
      </div>
      {(!!quotes.length || crypto) && <div className="kb-controls">
        <div role="tablist" aria-label="Odds view">
          {views.map((view, index) => <button key={view} type="button" role="tab" id={id + view} aria-controls={id}
            aria-selected={active === view} tabIndex={active === view ? 0 : -1}
            onClick={() => choose(view)}
            onKeyDown={event => {
              const next = event.key === "Home" ? views[0] : event.key === "End" ? views.at(-1)
                : event.key === "ArrowRight" ? views[(index + 1) % views.length]
                : event.key === "ArrowLeft" ? views.at(index - 1) : null;
              if (!next) return;
              event.preventDefault();
              choose(next);
              document.getElementById(id + next)?.focus();
            }}>
            {view === "Crypto" ? "Crypto 15m" : view}<span aria-hidden="true">{counts[view]}</span>
          </button>)}
        </div>
        {topics.size > 1 && <div className="kb-topic">
          <select aria-label="Market topic" aria-controls={id} value={topic}
            onChange={event => { setFilter(event.target.value); setLimit(pageSize); }}>
            <option value="">All topics ({rows.length})</option>
            {[...topics].map(([name, total]) => <option key={name} value={name}>{name} ({total})</option>)}
          </select>
          <ChevronDown size={16} aria-hidden="true" />
        </div>}
      </div>}
    </div>
    {!quotes.length && !crypto ? <p className="kb-note">{empty}</p> : <div id={id} role="tabpanel" aria-labelledby={id + active}>
      {active === "Crypto" ? <>
        {stream && <WatchLive rows={crypto ?? []} />}
        <CryptoPanel rows={crypto ?? []} everyMinute={everyMinute} />
      </> : active === "Matched" ? <>
        <p className="kb-note">{pairs.length
          ? "Best Yes asks. Gap is Polymarket minus Kalshi in percentage points, before fees. Available size can vary."
          : crypto?.length ? "See Crypto 15m for the same coin and window with different settlement rules."
          : noPairs + (quotes.length ? " Browse Kalshi for individual quotes." : "")}</p>
        {pairs.filter(pair => visible(pair.kalshi)).slice(0, limit).map(({ market, polyAsk, kalshiAsk, gap, ruleNote }) =>
          <button key={market.id} className="kb-row" type="button" onClick={() => { if (observedAt) setSelected({ market, observedAt }); }}
            aria-label={"Compare odds for " + market.question} aria-describedby={
              (ruleNote ? id + "-rules-" + market.id + " " : "") + id + "-prices-" + market.id
            }>
            <span className="kb-question">{market.question}
              {ruleNote && <small id={id + "-rules-" + market.id} className="kb-rules">
                Same outcome · <strong>Rules differ</strong>
              </small>}
            </span>
            <span className="kb-prices" id={id + "-prices-" + market.id}>
              <span><small>Polymarket</small>{cents(polyAsk)}</span>
              <span><small>Kalshi</small>{cents(kalshiAsk)}</span>
              <span className="kb-gap"><small>Gap</small>{gapLabel(gap)}</span>
            </span>
            <ChevronRight size={17} aria-hidden="true" />
          </button>)}
      </> : <>
        {!quotes.length ? <p className="kb-note">{empty}</p>
          : !pairs.length && !crypto?.length && <p className="kb-note">{noPairs} Showing Kalshi quotes.</p>}
        {quotes.filter(visible).slice(0, limit).map(row =>
          <a key={row.ticker} className="kb-row" href={row.href} target="_blank" rel="noopener noreferrer">
            <span className="kb-question">{row.title}
              {row.yes_sub_title && row.yes_sub_title !== row.title && <small>{row.yes_sub_title}</small>}
            </span>
            <span className="kb-prices">
              <span><small>Yes bid</small>{cents(row.yes_bid)}</span>
              <span><small>Yes ask</small>{cents(row.yes_ask)}</span>
            </span>
            <ArrowUpRight size={17} aria-label="Open on Kalshi" />
          </a>)}
      </>}
      {count > pageSize && <button className="kb-more" type="button" onClick={() => setLimit(limit < count ? limit + pageSize : pageSize)}>
        {limit < count ? "Show more" : "Show less"}
      </button>}
    </div>}
    {selected && <CompareOdds {...selected} onClose={() => setSelected(null)} />}
  </section>;
}

"use client";

import { ArrowUpRight, ChevronRight } from "lucide-react";
import { useId, useState } from "react";
import { pairedOdds } from "@/lib/paired-odds";
import type { KalshiFeed, KalshiMarket, PredictionMarket } from "@/lib/prediction-evidence";
import CompareOdds from "./compare-odds";
import "./kalshi-board.css";

const pageSize = 4;
const views = ["Matched", "Kalshi"] as const;
type View = typeof views[number];
const decimals = new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 });
const cents = (price: number) => decimals.format(price) + "¢";
const gapLabel = (gap: number) => (gap > 0 ? "+" : "") + decimals.format(gap) + " pp";
const utc = (value: string) => new Date(value).toISOString().slice(11, 16) + " UTC";

function isCurrent(row: KalshiMarket, now: number) {
  return Date.parse(row.observed_at) <= now && Date.parse(row.valid_until) > now && Date.parse(row.close_time) > now
    && row.yes_bid > 0 && row.yes_bid < row.yes_ask && row.yes_ask < 100
    && /^https:\/\/(?:www\.)?kalshi\.com\//i.test(row.href);
}

export default function KalshiBoard({ data, markets, observedAt, now }: {
  data: KalshiFeed;
  markets: PredictionMarket[];
  observedAt: string | null;
  now: number;
}) {
  const id = useId();
  const [chosen, setChosen] = useState<View | null>(null);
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
  const active = chosen ?? (pairs.length ? "Matched" : "Kalshi");
  const stamps = (active === "Matched" && pairs.length ? pairs.map(pair => pair.kalshi) : quotes)
    .map(row => row.observed_at).sort();
  const first = stamps[0], last = stamps.at(-1);
  const count = active === "Matched" ? pairs.length : quotes.length;
  const empty = data.status === "unavailable" ? "Kalshi quotes are unavailable."
    : data.status === "empty" ? "No two-sided Kalshi quotes in this snapshot."
    : current ? "No current two-sided Kalshi quotes in this snapshot."
    : "Kalshi quotes expired. Refresh for a new snapshot.";
  const noPairs = "No matching contracts in this snapshot.";
  function choose(view: View) {
    setChosen(view);
    setLimit(pageSize);
  }

  return <section className="kalshi-board" aria-label="Kalshi and Polymarket">
    <div className="kb-head">
      <div>
        <h2>Kalshi and Polymarket</h2>
        {first && last && <p>Limited coverage · Kalshi {utc(first) === utc(last) ? utc(first) : utc(first).slice(0,5) + "–" + utc(last)}
          {active === "Matched" && !!pairs.length && observedAt && " · Polymarket " + utc(observedAt)}
        </p>}
      </div>
      {!!quotes.length && <div role="tablist" aria-label="Odds view">
        {views.map(view => <button key={view} type="button" role="tab" id={id + view} aria-controls={id}
          aria-selected={active === view} tabIndex={active === view ? 0 : -1}
          onClick={() => choose(view)}
          onKeyDown={event => {
            const next = event.key === "Home" ? "Matched" : event.key === "End" ? "Kalshi"
              : ["ArrowRight", "ArrowLeft"].includes(event.key) ? (view === "Matched" ? "Kalshi" : "Matched") : null;
            if (!next) return;
            event.preventDefault();
            choose(next);
            document.getElementById(id + next)?.focus();
          }}>
          {view}<span aria-hidden="true">{view === "Matched" ? pairs.length : quotes.length}</span>
        </button>)}
      </div>}
    </div>
    {!quotes.length ? <p className="kb-note">{empty}</p> : <div id={id} role="tabpanel" aria-labelledby={id + active}>
      {active === "Matched" ? <>
        <p className="kb-note">{pairs.length
          ? "Best Yes asks. Gap is Polymarket minus Kalshi in percentage points, before fees. Available size can vary."
          : noPairs + " Browse Kalshi for individual quotes."}</p>
        {pairs.slice(0, limit).map(({ market, polyAsk, kalshiAsk, gap, ruleNote }) =>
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
        {!pairs.length && <p className="kb-note">{noPairs} Showing Kalshi quotes.</p>}
        {quotes.slice(0, limit).map(row =>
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

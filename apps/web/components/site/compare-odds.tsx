"use client";

import { ArrowLeftRight, ArrowRight, ArrowUpRight, ChevronDown, Clock3, TriangleAlert, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { comparisonQuote, yesGap } from "@/lib/compare-odds";
import { marketUrlSearch, polymarketSelectionKey } from "@/lib/market-workspace";
import { pairedOdds } from "@/lib/paired-odds";
import { predictionMarketHref, type PredictionMarket } from "@/lib/prediction-evidence";
import "./compare-odds.css";

type Props = {
  market: PredictionMarket;
  observedAt: string;
  report?: { title: string; url: string; source: string; expires_at?: string };
  inResearch?: boolean;
  onClose: () => void;
};

const signed = (value: number) => `${value > 0 ? "+" : ""}${value} pp`;
const closeDate = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC",
});

function VenueBook({ name, href, ask, bid, observedAt }: {
  name: string; href: string; ask: number; bid: number; observedAt: string;
}) {
  const date = new Date(observedAt);
  return <div>
    <a href={href} target="_blank" rel="noopener noreferrer">{name} <ArrowUpRight size={14} aria-hidden="true" /></a>
    <span>Yes ask</span>
    <strong>{ask}¢</strong>
    <span>Yes bid · {bid}¢</span>
    <small><time dateTime={observedAt} title={closeDate.format(date) + " UTC"}>{date.toISOString().slice(11, 19)} UTC</time></small>
  </div>;
}

function MatchedBooks({ pair, href, observedAt }: {
  pair: NonNullable<ReturnType<typeof pairedOdds>>; href: string; observedAt: string;
}) {
  const { kalshi, polyAsk, polyBid, kalshiAsk, kalshiBid, gap } = pair;
  return <>
    {pair.ruleNote && <div className="odds-warning">
      <strong><TriangleAlert size={16} aria-hidden="true" />Rules differ</strong>
      <p>{pair.ruleNote}</p>
    </div>}
    <div className="odds-pair odds-books">
      <VenueBook name="Polymarket" href={href} ask={polyAsk} bid={polyBid} observedAt={observedAt} />
      <VenueBook name="Kalshi" href={kalshi.href} ask={kalshiAsk} bid={kalshiBid} observedAt={kalshi.observed_at} />
    </div>
    <div className="odds-result" role="status">
      <b>{signed(gap)}</b>
      <span>{gap === 0 ? "Both Yes asks match." : "Polymarket’s Yes ask is " + (gap > 0 ? "higher" : "lower") + " than Kalshi’s."}</span>
    </div>
    <p className="odds-note">The gap compares the best Yes asks in percentage points before fees. Available size can vary. Check both settlement rules.</p>
  </>;
}

function PricePair({ quote, href, observedAt }: {
  quote: NonNullable<ReturnType<typeof comparisonQuote>>; href: string; observedAt: string;
}) {
  const hint = useId();
  const [entry, setEntry] = useState("");
  const gap = yesGap(quote.cents, entry);
  const invalid = !!entry.trim() && gap === null;

  return <>
    <p className="odds-hint">No automatic Kalshi match. To compare manually, check that the outcome, deadline and settlement rules agree.</p>
    <div className="odds-pair">
      <div>
        <a href={href} target="_blank" rel="noopener noreferrer">Polymarket <ArrowUpRight size={14} aria-hidden="true" /></a>
        <span>Yes price</span>
        <strong>{quote.cents}¢</strong>
        <small data-sign={Math.sign(quote.change ?? 0)}>{quote.change == null ? "24h unavailable" : `${signed(quote.change)} · 24h`}</small>
      </div>
      <div>
        <a href="https://kalshi.com/" target="_blank" rel="noopener noreferrer">Kalshi <ArrowUpRight size={14} aria-hidden="true" /></a>
        <label htmlFor={hint + "-price"}>Yes price</label>
        <div className="odds-entry">
          <input id={hint + "-price"} aria-label="Kalshi Yes price in cents" aria-invalid={invalid} aria-describedby={hint}
            inputMode="decimal" maxLength={7} autoComplete="off" placeholder="—" value={entry} onChange={event => setEntry(event.target.value)} />
          <span aria-hidden="true">¢</span>
        </div>
        <small>Enter manually</small>
      </div>
    </div>
    <div className="odds-result" id={hint} role="status" aria-atomic="true">
      {gap === null ? <span>{invalid ? "Enter 0 to 100 cents with up to two decimals." : "Enter a Kalshi price to see the gap."}</span>
        : <><b>{signed(gap)}</b><span>{gap === 0 ? "Both Yes prices match." : "Polymarket is " + (gap > 0 ? "higher" : "lower") + " by " +
          Math.abs(gap) + (Math.abs(gap) === 1 ? " percentage point." : " percentage points.")}</span></>}
    </div>
    <p className="odds-note">Feed snapshot at <time dateTime={observedAt}>{new Date(observedAt).toISOString().slice(11, 16)} UTC</time>. The gap excludes fees and spreads.</p>
  </>;
}

export default function CompareOdds({ market, observedAt, report, inResearch, onClose }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [now, setNow] = useState(Date.now);
  const quote = comparisonQuote(market, observedAt, now);
  const pair = pairedOdds(market, observedAt, now);
  const reportExpiry = report?.expires_at ? Date.parse(report.expires_at) : Infinity;
  const deadline = Math.min(pair?.deadline ?? Infinity, quote?.deadline ?? Infinity, reportExpiry > now ? reportExpiry : Infinity);
  const closeAt = Date.parse(market.end_date ?? "");
  const research = "/app/markets?" + marketUrlSearch({
    venue: "polymarket", contract: polymarketSelectionKey(market.id), side: 0, q: "",
  }) + "#market-research";

  useEffect(() => {
    const el = dialog.current!;
    const opener = document.activeElement;
    const previous = document.body.style.overflow;
    el.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      el.close();
      document.body.style.overflow = previous;
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    if (!Number.isFinite(deadline)) return;
    const expire = () => setNow(Date.now());
    const timer = window.setTimeout(expire, Math.max(0, deadline - Date.now() + 1));
    document.addEventListener("visibilitychange", expire);
    return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange", expire); };
  }, [deadline]);

  if (typeof document === "undefined") return null;
  return createPortal(<dialog className="rb-odds-dialog" ref={dialog} aria-labelledby={id} aria-describedby={id + "-question"}
    onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="odds-sheet">
      <header>
        <ArrowLeftRight size={18} aria-hidden="true" />
        <span id={id}>Compare odds</span>
        <button type="button" aria-label="Close comparison" onClick={onClose}><X size={18} /></button>
      </header>
      <h2 id={id + "-question"}>{market.question}</h2>
      {pair && <MatchedBooks pair={pair} href={predictionMarketHref(market)!} observedAt={pair.polyObservedAt} />}
      <p className="odds-close"><Clock3 size={14} aria-hidden="true" />
        {Number.isFinite(closeAt) ? <time dateTime={market.end_date!}>{pair ? "Polymarket · " : ""}{now < closeAt ? "Closes" : "Closed"} {closeDate.format(closeAt)} UTC</time> : "Close time unavailable"}
      </p>
      {pair && <p className="odds-close"><Clock3 size={14} aria-hidden="true" />
        <time dateTime={pair.kalshi.close_time}>Kalshi · Closes {closeDate.format(Date.parse(pair.kalshi.close_time))} UTC</time>
      </p>}
      {pair && <p className="odds-outcome">Kalshi · <strong>{pair.kalshi.title}</strong>
        {pair.kalshi.yes_sub_title && " · " + pair.kalshi.yes_sub_title}
      </p>}
      <details>
        <summary>Polymarket rules <ChevronDown size={16} aria-hidden="true" /></summary>
        <p>{market.description || "Check the settlement rules on Polymarket before comparing prices."}</p>
        {market.resolution_source && <p>Resolution source · {market.resolution_source}</p>}
      </details>
      {pair ? <details>
        <summary>Kalshi rules <ChevronDown size={16} aria-hidden="true" /></summary>
        <p><small>{pair.kalshi.ticker}</small></p>
        <p>{pair.kalshi.rules_primary || "Check the settlement rules on Kalshi before comparing prices."}</p>
        {pair.kalshi.rules_secondary && <p>{pair.kalshi.rules_secondary}</p>}
      </details>
        : market.kalshi_match ? <p className="odds-result" role="status">No current pair of quotes. Refresh the market feed to check again.</p>
        : quote ? <PricePair key={market.id + observedAt} quote={quote} href={predictionMarketHref(market)!} observedAt={observedAt} />
        : <p className="odds-result" role="status">No current Yes price. Refresh the market feed to check again.</p>}
      {report && reportExpiry > now && /^https?:\/\//i.test(report.url) && <a className="odds-report" href={report.url} target="_blank" rel="noopener noreferrer">
        <small>Related reporting · {report.source} <ArrowUpRight size={14} aria-hidden="true" /></small>
        <span>{report.title}</span>
      </a>}
      {inResearch
        ? <button className="odds-research" type="button" onClick={onClose}>Back to market research</button>
        : <a className="odds-research" href={research} onClick={onClose}>Open market research <ArrowRight size={17} aria-hidden="true" /></a>}
    </div>
  </dialog>, document.body);
}

"use client";

import { useRef, useState } from "react";
import { ArrowLeftRight, ArrowUpRight, Bitcoin, ChevronLeft, ChevronRight, Cpu, Globe2, Landmark, TriangleAlert, Trophy } from "lucide-react";
import { marketChange, marketVolume } from "@/lib/home-polymarket";
import type { marketPicks } from "@/lib/market-picks";
import CompareOdds from "./compare-odds";
import "./market-picks.css";

type MarketPick = ReturnType<typeof marketPicks>[number];
const cents = (price: number) => Math.round(price * 10_000) / 100 + "¢";

function topic(question: string) {
  if (/\b(crypto|btc|bitcoin|eth|ethereum|solana|satoshi|xrp)\b/i.test(question)) return Bitcoin;
  if (/\b(ai|nvidia|openai|gpt|apple|tesla|spacex|anthropic)\b/i.test(question)) return Cpu;
  if (/\b(election|president|fed|minister|rate|senate|governor|trump|congress)\b/i.test(question)) return Landmark;
  if (/\b(championship|cup|league|nfl|nba|vs|match|tournament|win)\b/i.test(question)) return Trophy;
  return Globe2;
}

function Question({ pick, onOpen }: { pick: MarketPick; onOpen: () => void }) {
  const { market, yes, move, observedAt, report, pair } = pick;
  const Icon = topic(market.question);
  return <button type="button" className="pick-card" aria-haspopup="dialog" onClick={onOpen}>
    <span className="pick-venue">
      <span className="pick-icon"><Icon size={22} strokeWidth={1.85} aria-hidden="true" /></span>
      {pair ? <>
        <span>Yes ask gap<small>Before fees</small></span>
        <span className="pick-delta pick-gap">{pair.gap > 0 ? "+" : ""}{pair.gap} pp
          <small>{pair.gap === 0 ? "Same ask" : pair.gap > 0 ? "Kalshi lower" : "Polymarket lower"}</small>
        </span>
      </> : <>
        <span>Polymarket<small>Snapshot · {new Date(observedAt).toISOString().slice(11,16)} UTC</small></span>
        {move != null && <span className="pick-delta" data-dir={Math.sign(move)}>{marketChange(move)}<small>Yes · 24h</small></span>}
      </>}
    </span>
    <strong className="pick-question">{market.question}</strong>
    {pair ? <span className="pick-quotes pick-asks">
      <span>Polymarket <b>{pair.polyAsk}¢</b>
        <time dateTime={pair.polyObservedAt}>{new Date(pair.polyObservedAt).toISOString().slice(11,16)} UTC</time>
      </span>
      <span>Kalshi <b>{pair.kalshiAsk}¢</b>
        <time dateTime={pair.kalshi.observed_at}>{new Date(pair.kalshi.observed_at).toISOString().slice(11,16)} UTC</time>
      </span>
    </span> : <span className="pick-quotes">
      <span>Yes <b>{cents(yes)}</b></span>
      <span>No <b>{cents(market.outcomes[1]!.price)}</b></span>
    </span>}
    <span className="pick-foot">
      {pair?.ruleNote ? <span className="pick-warning"><TriangleAlert size={14} aria-hidden="true"/>Rules differ</span>
        : <span>{report ? "Related news" : pair ? "Same outcome" : market.volume_24h != null ? marketVolume(market.volume_24h) + " vol · 24h" : "Yes / No"}</span>}
      <b><ArrowLeftRight size={14} aria-hidden="true"/>Compare with Kalshi</b>
    </span>
  </button>;
}

export default function MarketPicks({ picks, compact = false, loading }: {
  picks: MarketPick[]; compact?: boolean; loading: boolean;
}) {
  const [offset,setOffset] = useState(0);
  const [selected,setSelected] = useState<MarketPick | null>(null);
  const touch = useRef<{x:number;y:number} | null>(null);
  const count = picks.length;
  const first = count ? offset % count : 0;
  const advance = (by: number) => setOffset((first + by + count) % count);
  const visible = Array.from({length:Math.min(count, compact ? 1 : 3)}, (_,i) => picks[(first+i)%count]!);
  return <>
    {count > 0 ? <section className="pick-deck" data-compact={compact || undefined} aria-label="Prediction market comparisons"
      onKeyDown={e => {
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          e.preventDefault();
          advance(e.key === "ArrowRight" ? 1 : -1);
        }
      }}
      onTouchStart={e => {
        const t = e.touches[0];
        touch.current = t && e.touches.length === 1 ? {x:t.clientX,y:t.clientY} : null;
      }}
      onTouchCancel={() => { touch.current = null; }}
      onTouchEnd={e => {
        const t = e.changedTouches[0], start = touch.current;
        touch.current = null;
        if (!start || !t || e.touches.length) return;
        const dx = t.clientX - start.x;
        if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(t.clientY-start.y)*1.5) advance(dx < 0 ? 1 : -1);
      }}>
      <div className="pick-row">{visible.map((pick,slot) =>
        <Question key={slot} pick={pick} onOpen={() => setSelected(pick)} />
      )}</div>
      {count > 1 && <div className="pick-controls">
        <button type="button" aria-label="Previous question" onClick={() => advance(-1)}><ChevronLeft size={18}/></button>
        <span aria-live="polite" aria-atomic="true" className="pick-count">Question {first + 1} of {count}</span>
        <span aria-hidden="true" className="pick-pages">{picks.map(({ market },i) => <i key={market.id} data-at={i === first || undefined}/>)}</span>
        <button type="button" aria-label="Next question" onClick={() => advance(1)}><ChevronRight size={18}/></button>
      </div>}
    </section> : !compact && <div className="flight-venues">
      {loading ? <span role="status">Loading market questions…</span> : <>
        <a href="/app/markets?venue=polymarket">Explore Polymarket <ArrowUpRight size={16}/></a>
        <a href="/app/markets?venue=hyperliquid">Explore Hyperliquid <ArrowUpRight size={16}/></a>
      </>}
    </div>}
    {selected && <CompareOdds market={selected.market} observedAt={selected.observedAt}
      report={selected.report} onClose={() => setSelected(null)} />}
  </>;
}

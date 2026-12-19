"use client";

import { useId, useMemo, useState } from "react";
import { ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, CircleHelp } from "lucide-react";
import { closingBands, type ClosingBand } from "@/lib/closing-bands";
import type { derivatives } from "@/lib/signal-desk";
import CryptoMark from "./crypto-mark";
import "./signal-radar.css";

const price = (value: number) => value.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 4, minimumFractionDigits: 0 });
const pct = (value: number) => Number((value * 100).toFixed(2)) + "%";
const number = (value: number) => Number(value.toFixed(2));
const change = (value: number) => (number(value) > 0 ? "+" : "") + number(value).toFixed(2) + "%";
const date = (value: string) => new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const time = (value: string | number) => new Date(value).toISOString().slice(11,16) + " UTC";
type Desk = ReturnType<typeof derivatives>;

function Distribution({ band }: { band: ClosingBand }) {
  const values = [1 - band.lowerYes, band.implied, band.upperYes];
  const labels = ["≤ " + price(band.lower), "Implied range", "> " + price(band.upper)];
  return <figure className="rd-distribution" aria-label="Market-implied closing distribution">
    <div className="rd-meter" aria-hidden="true">
      {values.map((value, i) => <span key={i} style={{width: value * 100 + "%"}} />)}
    </div>
    <figcaption>{labels.map((label,i)=><div key={label}>
      <span>{label}</span><b>{pct(values[i]!)}</b>
    </div>)}</figcaption>
  </figure>;
}

function Bands({ bands }: { bands: ClosingBand[] }) {
  const [picked, setPicked] = useState<string>();
  const index = Math.max(0, bands.findIndex(b => b.lowerHref === picked));
  const b = bands[index]!;
  const step = (direction: number) => setPicked(bands[(index + direction + bands.length) % bands.length]!.lowerHref);
  const next = bands.find(row => row.ticker === b.ticker && row.lower === b.lower && row.upper === b.upper && row.endsAt !== b.endsAt);
  return <article className="rd-panel rd-range">
    <header>
      <CryptoMark ticker={b.ticker} />
      <div><h2>{b.ticker} closing range</h2><small>Polymarket · {date(b.endsAt)} at noon ET</small></div>
      {bands.length > 1 && <div className="rd-pager">
        <button type="button" aria-label="Previous closing range" onClick={()=>step(-1)}><ChevronLeft /></button>
        <button type="button" aria-label="Next closing range" onClick={()=>step(1)}><ChevronRight /></button>
      </div>}
    </header>
    <div key={b.lowerHref} aria-live="polite">
      <div className="rd-figure"><div><small>Market-implied</small><strong>{pct(b.implied)}</strong></div><span>above <b>{price(b.lower)}</b><br/>up to <b>{price(b.upper)}</b></span></div>
      <Distribution band={b}/>
      <p className="rd-note">{next ? <>Same range on <button type="button" onClick={()=>setPicked(next.lowerHref)}>{date(next.endsAt)} <b>{pct(next.implied)}</b> <ArrowUpRight size={14}/></button></> :
        <>Implied by two contracts with the same close.</>}</p>
    </div>
    <details className="rd-explain">
      <summary><CircleHelp size={15}/>How it’s priced <span>{time(b.observedAt)}</span><ChevronDown size={16}/></summary>
      <p>Both contracts use the same Binance {b.ticker}/USDT one-minute close. Subtract the higher strike’s Yes price from the lower strike’s Yes price.</p>
      <a href={b.lowerHref}>Above {price(b.lower)} <b>{pct(b.lowerYes)}</b><ArrowUpRight size={15}/></a>
      <a href={b.upperHref}>Above {price(b.upper)} <b>{pct(b.upperYes)}</b><ArrowUpRight size={15}/></a>
      <p>Their difference is {pct(b.implied)}. The two books imply {number(b.bid*100)}–{number(b.ask*100)}¢ before fees. Actual fills depend on depth. The market estimate can change before settlement.</p>
    </details>
  </article>;
}

type Position = Desk["positions"][number];
function Trend({ row, field }: { row: Position; field: "mark" | "oi" }) {
  const values = row.values.map(v => v[field]);
  const min = Math.min(...values), max = Math.max(...values);
  const start = row.values[0]!.at;
  const points = row.values.map(v => [1 + (v.at-start)*54/(row.observed-start), max === min ? 12 : 21 - (v[field]-min)*18/(max-min)].join(","));
  return <svg viewBox="0 0 56 24" aria-hidden="true" className="rd-trend">
    <polyline points={points.join(" ")} fill="none" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.8" strokeLinecap="round"/>
  </svg>;
}
function Metric({ row, field }: { row: Position; field: "mark" | "oi" }) {
  const value = field === "mark" ? row.price : row.interest;
  return <span data-sign={Math.sign(number(value))}><Trend row={row} field={field}/>{change(value)}</span>;
}

function Positions({ positions, onChart }: { positions: Position[]; onChart: (ticker: string) => void }) {
  const lead = positions[0]!;
  const same = positions.every(p=>p.minutes===lead.minutes);
  return <article className="rd-panel rd-positions">
    <header><div><h2>Positioning</h2><small>Hyperliquid perps{same && " · " + lead.minutes + " min"}</small></div>
      <div className="rd-pair-label"><span>Price</span><span>Open interest</span></div></header>
    <div className="rd-tape">
      {positions.map(row=><a key={row.id} href={`/app?perp=${encodeURIComponent(row.ticker)}&metric=open_interest#perps`}
        onClick={event=>{
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
          const target = document.getElementById("perps");
          if (!target) return;
          event.preventDefault();
          onChart(row.ticker);
          target.focus({preventScroll:true});
          target.scrollIntoView({block:"start"});
        }}>
        <strong><CryptoMark ticker={row.ticker}/>{row.ticker}{!same && <small>{row.minutes}m</small>}</strong>
        <Metric row={row} field="mark"/><Metric row={row} field="oi"/>
      </a>)}
    </div>
    <p className="rd-note">{lead.divergent ?
      <><b>{lead.ticker}</b> {lead.price > 0 ? "rose while open interest fell. Watch for positions to rebuild." : "fell as open interest grew. New exposure built into the drop."}</> :
      <>Open interest tracks outstanding contracts. It doesn’t tell you which side will win.</>}</p>
    <details className="rd-explain"><summary><CircleHelp size={15}/>Compare the moves <span>{time(lead.observed)}</span><ChevronDown size={16}/></summary>
      <p>Each row compares the mark price and open interest in coin units over the same samples. Each line uses its own scale. Select a coin to inspect its chart.</p>
    </details>
  </article>;
}

type Nearby = Desk["nearby"][number];
function StrikePlot({ row }: { row: Nearby }) {
  const gradient = useId();
  const [selected, select] = useState<number | null>(null);
  const { samples, threshold, flips } = row;
  const first = samples[0]!, last = samples.at(-1)!;
  const prices = samples.map(p=>p.price);
  const low = Math.min(threshold,...prices), high = Math.max(threshold,...prices);
  const y = (value: number) => high === low ? 35 : 62 - (value-low)*54/(high-low);
  const points = samples.map(p=>({x: 5+310*(p.at-first.at)/(last.at-first.at), y:y(p.price), above:p.price>threshold}));
  const path = points.map(p=>p.x+","+p.y).join(" ");
  const minutes = Math.round((last.at-first.at)/60_000);
  const summary = flips ? `${flips} side change${flips === 1 ? "" : "s"} in ${minutes} min` :
    `All ${samples.length} marks ${last.price>threshold?"above":"at or below"} in ${minutes} min`;
  const sample = selected === null ? null : samples[selected];
  const label = (item: typeof last) => `${time(item.at)} · ${price(item.price)}`;
  return <figure className="rd-plot">
    <svg viewBox="0 0 320 70" role="img" aria-label={`${row.ticker} mark against the dashed ${price(threshold)} strike. ${summary}. Low ${price(Math.min(...prices))}, high ${price(Math.max(...prices))}.`} preserveAspectRatio="none">
      <defs><linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
        <stop stopColor="currentColor" stopOpacity=".23"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/>
      </linearGradient></defs>
      <polygon points={`5,70 ${path} 315,70`} fill={`url(#${gradient})`}/>
      <line x1="0" y1={y(threshold)} x2="320" y2={y(threshold)} stroke="var(--desk-muted)" strokeDasharray="4 4"/>
      <polyline points={path} fill="none" stroke="currentColor" strokeLinejoin="round" strokeWidth="2.2" vectorEffect="non-scaling-stroke"/>
      {sample && <line x1={points[selected!]!.x} y1="0" x2={points[selected!]!.x} y2="70" stroke="var(--desk-muted)" />}
      {points.map((p,i)=><circle key={i} cx={p.x} cy={p.y} r={i===selected ? 5 : i===points.length-1 ? 4.5 : 3.2}
        fill={p.above?"var(--desk-up)":"var(--desk-down)"} stroke="var(--desk-card)" strokeWidth="1.25"/>)}
    </svg>
    <input type="range" min={0} max={samples.length-1} aria-label={row.ticker+" observed marks"}
      aria-valuetext={label(sample ?? last)} value={sample ? selected! : samples.length-1}
      onFocus={()=>select(samples.length-1)} onBlur={()=>select(null)}
      onChange={event=>select(event.currentTarget.valueAsNumber)}/>
    <figcaption><span>{sample ? label(sample) : summary}</span><span>Strike {price(threshold)}</span></figcaption>
  </figure>;
}

function Thresholds({ nearby }: { nearby: Nearby[] }) {
  const [picked, setPicked] = useState("");
  const index = Math.max(0, nearby.findIndex(c => c.id === picked));
  const row = nearby[index]!;
  const step = (direction: number) => setPicked(nearby[(index+direction+nearby.length)%nearby.length]!.id);
  const move = row.move && number(Math.abs(row.move.points));
  const multiple = row.spread && move && row.move ? row.spread / Math.abs(row.move.points) : null;
  return <article className="rd-panel rd-thresholds">
    <header>
      <CryptoMark ticker={row.ticker}/>
      <div><h2>{row.ticker} above {price(row.threshold)}?</h2><small>HIP-4 · {date(row.expiry)} at {time(row.expiry)}</small></div>
      {nearby.length > 1 && <div className="rd-pager">
        <button type="button" aria-label="Previous strike" onClick={()=>step(-1)}><ChevronLeft/></button>
        <button type="button" aria-label="Next strike" onClick={()=>step(1)}><ChevronRight/></button>
      </div>}
    </header>
    <div aria-live="polite">
      <div className="rd-mark"><strong>{price(row.reference)}</strong>
        <span data-sign={Math.sign(number(row.distance))}>{change(row.distance)} vs strike</span></div>
      {row.samples.length>0 && <StrikePlot key={row.id+row.observed} row={row}/>}
      <p className="rd-note">{row.spread == null ? "No two-sided quote." : row.insideSpread && row.move
        ? <>Yes {move ? (row.move.points < 0 ? "fell" : "rose") : "moved under"} {move || 0.01}¢ in {row.move.minutes} min. The <b>{number(row.spread)}¢ spread</b>{multiple && multiple>=1.1 ? ` is ${Number(multiple.toFixed(1))}× that move.` : " is wider."}</>
        : <>{row.thin && "Thin book · "}{number(row.spread)}¢ spread{row.move && ` · Yes moved ${number(row.move.points)} pp in ${row.move.minutes} min`}.</>}</p>
    </div>
    <div className="rd-strike-links">
      <details className="rd-explain"><summary><CircleHelp size={15}/>How to read it<ChevronDown size={16}/></summary>
        <p>Hyperliquid settles on its perp mark at expiry. {row.samples.length > 0 && "Drag across the chart to inspect individual marks. "}The last mark was {price(row.reference)} at {time(row.observed)}.
          {row.samples.length > 0 && ` We compare ${row.samples.length} observed marks with the strike. Additional crossings between samples are possible.`}
          {" "}A wide spread can make a midpoint move hard to trade.</p>
      </details>
      <a href={row.href}>Open market <ArrowUpRight size={16}/></a>
    </div>
  </article>;
}

export default function SignalRadar({ body, desk, now, onChart }: { onChart: (ticker:string) => void; body: unknown; desk: Desk; now: number }) {
  const bands = useMemo(()=>closingBands(body,now),[body,now]);
  const { positions, nearby } = desk;
  const [picked, setPicked] = useState("");
  const panels = [
    { label:"Strike watch", available:nearby.length, panel:<Thresholds nearby={nearby}/> },
    { label:"Close range", available:bands.length, panel:<Bands bands={bands}/> },
    { label:"Positioning", available:positions.length, panel:<Positions onChart={onChart} positions={positions}/> },
  ].filter(item=>item.available);
  if (!panels.length) return null;
  const selected = panels.some(row=>row.label===picked) ? picked : panels[0]!.label;
  return <section className="rd-radar" aria-label="Market insights">
    {panels.length>1 && <div className="rd-picker" role="group" aria-label="Choose a market insight">
      {panels.map(item=><button type="button" key={item.label} aria-pressed={selected===item.label} onClick={()=>setPicked(item.label)}>{item.label}</button>)}
    </div>}
    <div className="rd-panels" data-count={panels.length}>
      {panels.map(item=><div key={item.label} data-selected={selected===item.label}>{item.panel}</div>)}
    </div>
  </section>;
}

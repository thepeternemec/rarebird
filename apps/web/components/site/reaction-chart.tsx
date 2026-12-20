"use client";

import { useId, useState, type PointerEvent } from "react";
import { clock, money, rounded, signed, type Reaction } from "@/lib/market-reactions";

type Metric = "price" | "odds" | "interest";
type Point = { at: number; value: number };
const cents = (n: number) => rounded(n) + "¢";
const interest = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 3 });
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumSignificantDigits: 4 });
const change = (n: number, unit = "%") =>
  <span className="mp-move" data-direction={Math.sign(rounded(n))}>{signed(n)}{unit}</span>;

function QuoteRange({ q }: { q: NonNullable<Reaction["quote"]> }) {
  return <div className="mp-book-range">
    <div><span>Bid <b>{cents(q.bid)}</b></span><span>Ask <b>{cents(q.ask)}</b></span></div>
    <div className="mp-book-track" aria-hidden="true">
      <span style={{ left: q.bid + "%", width: (q.ask - q.bid) + "%" }} />
      <i style={{ left: q.yes + "%" }} />
    </div>
    <div><span>0¢</span><strong>{cents(q.ask - q.bid)} spread</strong><span>100¢</span></div>
    <small>Latest Yes book · {clock(q.at)} UTC</small>
  </div>;
}

function series(r: Reaction, metric: Metric): Point[] {
  if (metric === "odds") return r.quote?.history.map(p => ({ at: p.at, value: p.yes })) ?? [];
  const trades = r.perp.minuteCloses;
  if (metric === "price" && trades)
    return trades.closes.map((value, i) => ({ at: trades.start + i * 60_000, value }));
  return r.perp.values.map(p => ({ at: p.at, value: metric === "price" ? p.price : p.contracts }));
}

function Plot({ r, metric }: { r: Reaction; metric: Metric }) {
  const gradient = useId();
  const [picked, pick] = useState<number | null>(null);
  const points = series(r, metric);
  if (metric === "odds" && r.quote && points.length < 2) return <QuoteRange q={r.quote} />;
  if (points.length < 2) return null;
  const line = metric === "price" && !!r.perp.minuteCloses;
  const first = points[0]!, last = points.at(-1)!;
  const index = points.findIndex(p => p.at === picked);
  const selected = points[index] ?? last;
  const format = metric === "odds" ? cents : metric === "price" ? money : interest;
  const title = line ? "1m closes" : metric === "price" ? "Perp marks" : metric === "interest" ? "Open interest" : "Yes midpoint";
  const delta = (p: Point) => 100 * (p.value / first.value - 1);
  // Sparse snapshots are deltas from the first observation. A missing interval
  // has no connecting segment. Contract prices use their native 0–100¢ scale.
  const relative = !line && metric !== "odds";
  const value = (p: Point) => relative ? delta(p) : p.value;
  const values = points.map(value);
  let low = Math.min(...values), high = Math.max(...values);
  if (metric === "odds") { low = 0; high = 100; }
  else if (relative) {
    const extent = Math.max(.01, Math.abs(low), Math.abs(high));
    low = Math.min(low, -extent * .12);
    high = Math.max(high, extent * .12);
  } else {
    const mid = (low + high) / 2, pad = Math.max((high - low) / 2, mid * .00015, .0001);
    low = mid - pad; high = mid + pad;
  }
  const inset = line ? 0 : 5;
  const x = (at: number) => inset + (100 - 2 * inset) * (at - first.at) / (last.at - first.at);
  const y = (v: number) => 91 - 82 * (v - low) / (high - low);
  const path = line ? points.map((p, i) => `${i ? "L" : "M"}${(x(p.at) * 10).toFixed(2)} ${(y(p.value) * 2).toFixed(2)}`).join("") : "";
  const marker = Date.parse(r.news?.item.published_at ?? "");
  const hasNews = marker >= first.at && marker <= last.at;
  const label = `${clock(selected.at)} UTC · ${title} ${format(selected.value)}${metric === "interest" ? " " + r.ticker : ""}`;
  const nearest = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const pos = (event.clientX - rect.left) / rect.width * 100;
    pick(points.reduce((best,p) => Math.abs(x(p.at) - pos) < Math.abs(x(best.at) - pos) ? p : best).at);
  };
  const timeLabels = [first.at, (first.at + last.at) / 2, last.at];
  const grid = relative ? [high, 0, low].filter(n => n === 0 || Math.abs(y(n) - y(0)) >= 17) : [high, (high + low) / 2, low];
  // Keep the three price ticks aligned, including trailing zeros.
  const digits = Math.max(0, Math.min(4, 4 - Math.floor(Math.log10(high))));
  const axis = (v: number) => {
    if (relative) return v === 0 ? "0%" : signed(v) + "%";
    if (line) return "$" + v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
    return cents(v);
  };
  return <div className="mp-history" data-mode={line ? "line" : "bars"} data-metric={metric}>
    <div className="mp-caption">
      <span>{title}{relative && index < 0 && ` vs ${clock(first.at)}`}
        {line && index < 0 && <strong> · {money(last.value)}</strong>}</span>
      {index >= 0 ? <strong>{clock(selected.at)} UTC · {format(selected.value)}{metric === "interest" && " " + r.ticker}</strong>
        : metric === "odds" && r.quote ? <span>Bid {cents(r.quote.bid)} · Ask {cents(r.quote.ask)}</span>
        : <span>{hasNews && <b>News {clock(marker)} · </b>}{line ? "1h" : points.length + " samples"} · UTC</span>}
    </div>
    <div className="mp-field">
      {grid.map(v => <div key={v} aria-hidden="true" className="mp-gridline" style={{ top: y(v) + "%" }}>
        <span>{axis(v)}</span></div>)}
      <div className="mp-plot" role="slider" aria-label={r.ticker + " reaction timeline"} tabIndex={0}
        aria-valuetext={label} aria-valuemin={0} aria-valuemax={points.length - 1} aria-valuenow={index < 0 ? points.length - 1 : index}
        onKeyDown={e => {
          const at = index < 0 ? points.length - 1 : index;
          const keys: Record<string,number> = { ArrowRight: at + 1, ArrowUp: at + 1, ArrowLeft: at - 1, ArrowDown: at - 1,
            Home: 0, End: points.length - 1, PageUp: at + 10, PageDown: at - 10 };
          const next = keys[e.key];
          if (next === undefined) return;
          e.preventDefault();
          pick(points[Math.max(0, Math.min(points.length - 1, next))]!.at);
        }}
        onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); nearest(e); }}
        onPointerMove={nearest} onPointerLeave={e => { if (e.pointerType === "mouse" && !e.buttons) pick(null); }}
        onPointerCancel={() => pick(null)} onBlur={() => pick(null)}>
        {line ? <svg viewBox="0 0 1000 200" preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
            <stop stopColor="currentColor" stopOpacity=".34"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/>
          </linearGradient></defs>
          <path d={path + "L1000 200H0Z"} fill={`url(#${gradient})`}/>
          <path d={path} fill="none" stroke="currentColor" strokeLinejoin="round" strokeLinecap="round" strokeWidth="2.15" vectorEffect="non-scaling-stroke"/>
        </svg> : points.map(p => <i key={p.at} className="mp-bar" data-direction={Math.sign(value(p))}
          data-active={p === selected} style={{ left: x(p.at) + "%", top: Math.min(y(0), y(value(p))) + "%",
            height: Math.abs(y(0) - y(value(p))) + "%" }}/>)}
        {hasNews && <i className="mp-news-mark" style={{ left: x(marker) + "%" }}/>}
        {index >= 0 && <i className="mp-guide" style={{ left: x(selected.at) + "%" }}/>}
        {(line || index >= 0) && <i className="mp-point" style={{ top: y(value(selected)) + "%", left: x(selected.at) + "%" }}/>}
      </div>
    </div>
    <div className="mp-times" aria-hidden="true">
      {timeLabels.map(at => <span key={at}>{clock(at)}</span>)}
    </div>
  </div>;
}

export default function Chart({r}: {r: Reaction}) {
  const [metric, show] = useState<Metric>("price");
  const q = r.quote;
  const active = metric === "odds" && !q ? "price" : metric;
  return <figure className="mp-chart" aria-label={r.ticker + " market history"}>
    <div className="mp-numbers" role="group" aria-label="Choose chart">
      <button type="button" aria-pressed={active === "price"} onClick={() => show("price")}>
        <small>Perp mark</small><strong>{money(r.last.price)}</strong>{change(r.price)}
      </button>
      {q && <button type="button" aria-pressed={active === "odds"} onClick={() => show("odds")}>
        <small>Yes {q.venue === "Hyperliquid" ? "mid" : "price"}</small><strong>{cents(q.yes)}</strong>
        {q.points != null ? change(q.points," pp") : <span>Latest book</span>}
      </button>}
      <button type="button" aria-pressed={active === "interest"} onClick={() => show("interest")}>
        <small>Open interest</small><strong title={interest(r.last.contracts) + " " + r.ticker}>{compact.format(r.last.contracts)}</strong>{change(r.oi)}
      </button>
    </div>
    <Plot key={active} r={r} metric={active}/>
  </figure>;
}

"use client";

import ShareDiscovery from "./share-discovery";
import { useId, useState } from "react";
import { Check, Link2, Layers3, Calculator } from "lucide-react";
import type { HyperliquidWorkspaceContract } from "@rarebird/api";
import { cumulativeDepth, estimateDepth, validDepth } from "@/lib/book-depth";
import { hyperliquidWorkspaceHref } from "@/lib/market-workspace";

const amount = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 8 });
const cost = (value: number) => value.toLocaleString("en-US", { minimumFractionDigits: 3, maximumFractionDigits: 8 });
const price = (value: number) => amount(value) + "¢";

export function ContractLink({ contract }: { contract: HyperliquidWorkspaceContract }) {
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");
  const path = hyperliquidWorkspaceHref(contract);
  return <>{state === "manual"
    ? <input aria-label="Contract link" readOnly autoFocus onFocus={event => event.currentTarget.select()}
        value={new URL(path, window.location.origin).href} onBlur={() => setState("idle")} />
    : <button type="button" className="depth-copy" onBlur={() => setState("idle")} onClick={async () => {
      try {
        await navigator.clipboard.writeText(new URL(path, window.location.origin).href);
        setState("copied");
      } catch { setState("manual"); }
    }}>{state === "copied" ? <Check size={14} /> : <Link2 size={14} />}
    <span aria-live="polite">{state === "copied" ? "Copied" : "Copy link"}</span></button>}
    <ShareDiscovery key={path} compact view={{
      path, subject: "Hyperliquid", kind: "contract", description: contract.question
    }} />
  </>;
}

type Book = NonNullable<HyperliquidWorkspaceContract["book"]>;

function DepthChart({ book, spread }: { book: Book; spread: number }) {
  const uid = useId();
  const [cursor, setCursor] = useState<string | null>(null);
  const bids = cumulativeDepth(book.bids), asks = cumulativeDepth(book.asks);
  const maximum = Math.max(bids.at(-1)!.total, asks.at(-1)!.total);
  // Ordinal x axis. Each step represents one displayed level, even for an uneven tick size.
  const sides = [bids, asks].map((levels, side) => {
    const name = side === 0 ? "Bid" : "Ask", start = side === 0 ? 48 : 52;
    const step = (side === 0 ? -48 : 48) / levels.length;
    const points = levels.map((level, index) => ({
      ...level, key: name + index, name, x: start + (index + .5) * step,
      y: 100 - 92 * level.total / maximum, width: Math.abs(step),
    }));
    const path = `M ${start} 100 ` + points.map(p => `V ${p.y} h ${step}`).join(" ");
    return { name, points, path, start };
  });
  const points = [...sides[0]!.points].reverse().concat(sides[1]!.points);
  const active = points.find(p => p.key === cursor);
  return <section className="depth-chart" aria-label="Cumulative book depth">
    <header><h2><Layers3 size={16}/>Book depth</h2><span>Cumulative shares</span></header>
    <div className="depth-legend">
      <b data-side="Bid">Bid {price(bids[0]!.price_cents)}</b>
      <span>{price(spread)} spread</span>
      <b data-side="Ask">Ask {price(asks[0]!.price_cents)}</b>
    </div>
    <div className="depth-plot" onPointerLeave={() => setCursor(null)}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {[8, 31, 54, 77, 100].map(y => <path key={y} d={`M0 ${y}H100`} className="depth-grid"/>)}
        <path className="depth-grid" d="M50 0V100"/>
        {sides.map(side => <g key={side.name} data-side={side.name}>
          <defs>
            <linearGradient id={uid + side.name} x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="currentColor" stopOpacity=".33"/>
              <stop offset="1" stopColor="currentColor" stopOpacity=".035"/>
            </linearGradient>
          </defs>
          <path d={side.path + ` V100 Z`} fill={`url(#${uid + side.name})`}/>
          <path d={side.path} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
        </g>)}
      </svg>
      {points.map(point => <button type="button" key={point.key} data-side={point.name}
        style={{ left: (point.x - point.width / 2) + "%", width: point.width + "%" }}
        aria-label={`${point.name} ${price(point.price_cents)}, ${amount(point.shares)} shares, ${amount(point.total)} cumulative`}
        onFocus={() => setCursor(point.key)} onPointerEnter={() => setCursor(point.key)}
        onClick={() => setCursor(point.key)} onBlur={() => setCursor(null)}>
        <i style={{ top: point.y + "%" }} />
      </button>)}
      {active ? <div className="depth-tip" style={{ [active.x < 50 ? "right" : "left"]: 0 }}>
        <b data-side={active.name}>{active.name} · {price(active.price_cents)}</b>
        <span>{amount(active.shares)} shares</span>
        <span>{amount(active.total)} cumulative</span>
      </div> : <span className="depth-high">{amount(maximum)}</span>}
    </div>
    <div className="depth-axis"><span>{price(bids.at(-1)!.price_cents)}</span><span>Price levels</span><span>{price(asks.at(-1)!.price_cents)}</span></div>
  </section>;
}

export default function ContractDepth({ contract }: { contract: HyperliquidWorkspaceContract }) {
  const [input, setInput] = useState("100");
  const { book, quote } = contract;
  if (!quote || !validDepth(book)) return null;
  const size = Number(input);
  const fill = /^\d{1,7}$/.test(input) ? estimateDepth(book, size) : null;
  const published = size === 100 ? quote.fill_estimate : null;
  const complete = fill?.complete && (!published || published.complete);
  const total = published ? published.total_cost_usdc : fill?.total;
  const average = published ? published.average_price_cents : fill?.average;
  return <div className="depth-workspace">
    <DepthChart book={book} spread={quote.spread_cents} />
    <section className="depth-size" aria-label="Share cost estimator">
      <header><h2><Calculator size={16} />Estimate cost</h2><span>Before fees</span></header>
      <div className="depth-controls">
        <label><input inputMode="numeric" autoComplete="off" maxLength={7} aria-label="Number of shares"
          value={input} onChange={event => setInput(event.target.value)} aria-invalid={!fill} />shares</label>
        <div>{[25, 50, 100, 250].map(n => <button type="button" key={n} aria-pressed={size === n} onClick={() => setInput(String(n))}>{n}</button>)}</div>
      </div>
      <div className="depth-result" aria-live="polite">
        {!fill ? <p>Enter 1 to 1,000,000 whole shares.</p> : complete && total != null && average != null
          ? <><div><strong>{cost(total)}</strong> USDC</div><span>{cost(average)}¢ average · {fill.fills.length} ask {fill.fills.length === 1 ? "level" : "levels"}</span></>
          : <p>Only {amount(fill.filled)} of {amount(size)} shares available. Full cost unavailable.</p>}
      </div>
      {fill && <div className="depth-breakdown" aria-label="Shares taken at each ask price">
        <div className="depth-allocation" aria-hidden="true">{fill.fills.map((row, i) =>
          <span key={row.price} style={{ width: row.shares / size * 100 + "%", opacity: 1 - i * .16 }} />)}</div>
        <div>{fill.fills.map(row => <span key={row.price}>{amount(row.shares)} × {price(row.price)}</span>)}</div>
      </div>}
    </section>
  </div>;
}

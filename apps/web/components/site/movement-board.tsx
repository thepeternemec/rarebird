import Link from "next/link";
import { useState, type ReactNode } from "react";
import { ArrowUpRight, ChevronDown, ChevronRight } from "lucide-react";
import { byMagnitude, moveWindow, percentMove, significant, windows, type Movement, type Movements, type Period } from "@/lib/movement";
import AssetMark from "./asset-mark";
import type { HomeAttentionEntry } from "@/lib/home-attention";
import { workspaceAssetHref } from "@/lib/workspace-links";
import "./movement-board.css";

const clock = (at: number) => new Date(at).toISOString().slice(11, 16) + " UTC";
const sessionDay = (at: number) => new Date(at).toLocaleDateString("en-US", {month:"short",day:"numeric",timeZone:"America/New_York"});
const tone = (n: number) => Math.abs(n) < .005 ? "flat" : n > 0 ? "up" : "down";

function Strength({ row, scale }: { row: Movement; scale: number }) {
  return <span aria-hidden="true" className="mv-track" data-move={tone(row.percent)}>
    <i style={{width: Math.min(50, Math.abs(row.percent) / scale * 50) + "%"}}/>
  </span>;
}

function News({ row }: {row: Movement}) {
  const report = row.report;
  if (!report) return null;
  return <a className="mv-story" target="_blank" rel="noopener noreferrer" href={report.url}>
    <span>TypeSafe AI · {report.source} · {clock(Date.parse(report.published_at))} <ArrowUpRight size={13}/></span>
    {report.title}
  </a>;
}

export function MovementPreview({ rows }: { rows: Movement[] }) {
  const scale = Math.abs(rows[0]!.percent);
  return <section className="mv-preview" aria-label="Top movers">
    <header><h2>Top movers</h2><span>{rows[0]!.period === "recent" ? "Short term" : "Past hour"}</span></header>
    {rows.map(row => <Link key={row.id} href={row.href + "#asset-window"} prefetch={false}>
      <AssetMark ticker={row.ticker} coinId={row.coinId}/>
      <span className="mv-symbol"><b>{row.ticker}</b><small>{row.asset === "equity" ? "Stock" : "Crypto"} · {moveWindow(row)}</small></span>
      <Strength row={row} scale={scale}/>
      <strong data-move={tone(row.percent)}>{percentMove(row.percent)}</strong>
    </Link>)}
    <nav><Link href="/app/crypto" prefetch={false}>Crypto movers <ChevronRight size={14}/></Link>
      <Link href="/app/stocks" prefetch={false}>Stock movers <ChevronRight size={14}/></Link></nav>
  </section>;
}

export function AssetMovement({ id, groups }: { id?: string; groups: Movements }) {
  const rows = Object.values(groups).flatMap(group => id && group.has(id) ? [group.get(id)!] : []);
  const primary = rows[0];
  if (!primary) return <p className="mv-none">No verified move for this asset in the current snapshot.</p>;
  const relative = primary.relative;
  return <div className="mv-focus">
    <div className="mv-figures">
      {rows.map(row => <div key={row.period}>
        <span>{row.period === "session" ? "vs prior close" : "Past " + moveWindow(row)}</span>
        <strong data-move={tone(row.percent)}>{percentMove(row.percent)}</strong>
      </div>)}
      {relative != null && primary.ticker !== (primary.asset === "equity" ? "SPY" : "BTC") &&
        <div><span>vs {primary.asset === "equity" ? "SPY" : "BTC"} · {moveWindow(primary)}</span>
          <strong data-move={tone(relative)}>{relative > 0 ? "+" : ""}{relative.toFixed(2)} pp</strong></div>}
    </div>
    <p>{primary.source} · {primary.period === "session" && sessionDay(primary.at) + " · "}{clock(primary.at)}</p>
    <News row={primary}/>
  </div>;
}

// Surface a development even when its asset has no visible percentage change.
function DevelopingLead({ entry }: {entry?: HomeAttentionEntry}) {
  const d = entry?.development, report = entry?.report;
  if (!entry || !d || !report || d.phase === "moving" || entry.assessment?.finding === "conflicting_evidence") return null;
  const count = d.sample_watch?.observations.length;
  const context = d.pairing ? "Sampled range under 0.5% in price and 2 points in odds"
    : d.price_watch ? "1m closes within 0.5% · Odds unverified"
    : count ? `${count} prices within 0.5% · Odds unverified` : "Price reaction unconfirmed";
  return <aside className="mv-lead" aria-label="Developing news">
    <div><b>Developing · {entry.ticker}</b><span>{clock(Date.parse(report.published_at))}</span></div>
    <Link href={workspaceAssetHref(entry.beat_id) + "#asset-window"} prefetch={false}>{report.title}</Link>
    <small>{context}</small>
    <a target="_blank" rel="noopener noreferrer" href={report.url}>{report.source} <ArrowUpRight size={13} aria-hidden="true"/></a>
  </aside>;
}

const filters = ["All moves", "Gainers", "Losers", "With news"] as const;
export default function MovementBoard({ stock, groups, loading, tools, lead }: {
  stock: boolean; groups: Movements; loading: boolean; tools: ReactNode; lead?: HomeAttentionEntry;
}) {
  const [picked, setPicked] = useState<Period | null>(null);
  const [filter, setFilter] = useState<typeof filters[number]>("All moves");
  const [limit, setLimit] = useState(8);
  const periods: Period[] = stock ? ["recent","session"] : ["recent","hour","day"];
  const available = periods.filter(p => Array.from(groups[p].values()).some(significant));
  const period = picked ?? available[0] ?? (stock ? "session" : "hour");
  const ranked = Array.from(groups[period].values()).filter(significant).sort(byMagnitude);
  const latest = Math.max(...ranked.map(row => row.at));
  const next = period === "day" ? "hour" : stock ? "session" : "day";
  const news = ranked.filter(row => row.report);
  const rows = filter === "With news" ? news : filter === "All moves" ? ranked :
    ranked.filter(row => filter === "Gainers" ? row.percent > 0 : row.percent < 0);
  const comparison = next !== period && rows.some(row => groups[next].has(row.id));
  const scale = Math.abs(ranked[0]?.percent ?? 1);
  const source = ranked[0]?.source;
  const stamp = Number.isFinite(latest) ? period === "session" ? sessionDay(latest) + " · vs prior close" : "Latest " + clock(latest) : null;
  return <section className="mv-board" aria-label="Movement scanner">
    <header>
      <h1>{stock ? "Stock" : "Crypto"} movers</h1>
      {tools}
    </header>
    {filter === "All moves" && <DevelopingLead entry={lead}/>}
    <div className="mv-subhead">
      <p>{!stamp ? (loading ? "Checking saved moves…" : "No moves in this window") :
        <>{source === "CoinGecko" ? <a href="https://www.coingecko.com/" target="_blank" rel="noreferrer">CoinGecko</a> : source} · {stamp}</>}</p>
      {available.length > 0 && <div className="mv-period" role="group" aria-label="Change window">
        {periods.map(p => <button key={p} type="button" disabled={!available.includes(p) && p !== period}
          aria-pressed={p === period} onClick={() => {setPicked(p); setLimit(8);}}>
          {windows[p]}</button>)}
      </div>}
    </div>
    <div className="mv-filters" role="group" aria-label="Filter moves">
      {filters.map(label => <button type="button" key={label} aria-pressed={filter === label}
        onClick={() => {setFilter(label);setLimit(8);}}>{label}{label === "With news" && news.length > 0 && <span> {news.length}</span>}</button>)}
    </div>
    {rows.length ? <>
      <div className="mv-columns mv-labels" aria-hidden="true" data-compare={comparison}>
        <span>{stock ? "Stock" : "Coin"}</span><span/>
        <span>{period === "recent" ? "Move" : windows[period]}</span>
        {comparison && <span>{windows[next]}</span>}<span/>
      </div>
      <ol aria-label="Movers ranked by absolute change">
        {rows.slice(0,limit).map(row => {
          const context = groups[next].get(row.id);
          return <li key={row.id}>
            <Link href={row.href + "#asset-window"} prefetch={false} className="mv-columns mv-link" data-compare={comparison}
              aria-label={row.ticker + " " + row.name + " " + percentMove(row.percent) + " " + moveWindow(row) + " · View movement and news"}>
              <span className="mv-name"><AssetMark ticker={row.ticker} coinId={row.coinId}/>
                <span><b>{row.ticker}</b><small>{row.name}</small></span></span>
              <Strength row={row} scale={scale}/>
              <strong data-move={tone(row.percent)}>{percentMove(row.percent)}
                {period === "recent" && <small>{row.minutes}m</small>}</strong>
              {comparison && <span className="mv-context" data-move={context ? tone(context.percent) : undefined}>
                {context ? percentMove(context.percent) : "—"}</span>}
              <ChevronRight className="mv-go" size={16}/>
            </Link>
            <News row={row}/>
          </li>;
        })}
      </ol>
      {limit < rows.length && <button type="button" className="mv-more" onClick={()=>setLimit(n=>n+12)}>Show more <ChevronDown size={16}/></button>}
      <p className="mv-note">{period === "recent" ? "Ranked by absolute change over the minutes shown." :
        period === "session" ? "Latest available session, measured against the previous close." : "Ranked by absolute change across fresh observations."}
        {news.length > 0 && " TypeSafe AI matches related news. Timing alone doesn’t establish cause."}</p>
    </> : <div className="mv-empty" role="status">{loading ? "Looking for moves…" :
      filter === "With news" ? "No moves with matching TypeSafe AI news in this window." :
      filter !== "All moves" ? "No " + filter.toLowerCase() + " in this window." : "No fresh moves in this window."}
      <a href="#market-attention">See market attention <ArrowUpRight size={14}/></a></div>}
  </section>;
}

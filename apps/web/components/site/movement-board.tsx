import Link from "next/link";
import { useState, type ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, ChevronDown, ChevronRight, Newspaper } from "lucide-react";
import { byMagnitude, moveWindow, percentMove, significant, windows, type Movement, type Movements, type Period } from "@/lib/movement";
import AssetMark from "./asset-mark";
import type { HomeAttentionEntry } from "@/lib/home-attention";
import { workspaceAssetHref } from "@/lib/workspace-links";
import "./movement-board.css";

const clock = (at: number) => new Date(at).toISOString().slice(11, 16) + " UTC";
const sessionDay = (at: number) => new Date(at).toLocaleDateString("en-US", {month:"short",day:"numeric",timeZone:"America/New_York"});
const tone = (n: number) => Math.abs(n) < .005 ? "flat" : n > 0 ? "up" : "down";

function Change({ row }: { row: Movement }) {
  const Arrow = row.percent < 0 ? ArrowDownRight : ArrowUpRight;
  return <strong className="mv-change" data-move={tone(row.percent)}>
    <Arrow size={16} strokeWidth={2.2} aria-hidden="true"/>
    {percentMove(row.percent)}
  </strong>;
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
  if (!rows.length) return null;
  return <section className="mv-preview" aria-label="Top movers">
    <header>
      <h2>Top movers</h2>
      <nav aria-label="All movers">
        <Link href="/app/crypto" aria-label="Crypto movers" prefetch={false}>Crypto <ChevronRight size={14} aria-hidden="true"/></Link>
        <Link href="/app/stocks" aria-label="Stock movers" prefetch={false}>Stocks <ChevronRight size={14} aria-hidden="true"/></Link>
      </nav>
    </header>
    <div className="mv-strip">
      {rows.slice(0, 5).map(row => <Link key={row.id} href={row.href + "#asset-window"} prefetch={false}
        aria-label={[row.ticker, row.name, moveWindow(row), percentMove(row.percent)].join(" ")}>
        <AssetMark ticker={row.ticker} coinId={row.coinId}/>
        <span className="mv-symbol"><b>{row.ticker}</b><small>{row.name}</small></span>
        <span className="mv-window">{moveWindow(row)}</span>
        <Change row={row}/>
      </Link>)}
    </div>
  </section>;
}

export function AssetMovement({ id, groups, entry }: { id?: string; groups: Movements; entry?: HomeAttentionEntry }) {
  const rows = Object.values(groups).flatMap(group => id && group.has(id) ? [group.get(id)!] : []);
  const primary = rows[0];
  if (!primary) return <div className="mv-focus">
    <p className="mv-none">No verified move for this asset in the current snapshot.</p>
    <SignalHeadline entry={entry} detail/>
  </div>;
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
    {entry?.report && entry.assessment?.finding !== "conflicting_evidence"
      ? <SignalHeadline entry={entry} detail/> : <News row={primary}/>}
  </div>;
}

// A headline can be worth reading even when no price move qualifies.
function SignalHeadline({ entry, detail = false }: {entry?: HomeAttentionEntry; detail?: boolean}) {
  const report = entry?.report;
  if (!entry || !report || entry.assessment?.finding === "conflicting_evidence") return null;
  const d = entry.development?.phase === "moving" ? undefined : entry.development;
  const count = d?.sample_watch?.observations.length;
  const context = !d ? null : d.pairing ? "Sampled swings below 0.5% in price and 2 points in odds"
    : d.price_watch ? "1m closes within 0.5% · Odds unverified"
    : count ? `${count} prices within 0.5% · Odds unverified` : "Price reaction unconfirmed";
  const label = d?.pairing ? "Early signal" : d?.price_watch || d?.sample_watch ? "Price watch"
    : d?.phase === "follow_up" ? "Follow-up" : d ? "Developing" : "News watch";
  return <aside className="mv-lead" aria-label={d ? "Developing news" : "News watch"}>
    <div><b><Newspaper size={15} aria-hidden="true"/>{label} · {entry.ticker}</b>
      <time dateTime={report.published_at}>{clock(Date.parse(report.published_at))}</time></div>
    {detail ? <strong>{report.title}</strong> :
      <Link href={workspaceAssetHref(entry.beat_id) + "#asset-window"} prefetch={false}>{report.title} <ChevronRight size={16} aria-hidden="true"/></Link>}
    {context && <small>{context}</small>}
    <a className="mv-source" target="_blank" rel="noopener noreferrer" href={report.url}>{report.source} <ArrowUpRight size={13} aria-hidden="true"/></a>
  </aside>;
}

const filters = ["All moves", "Gainers", "Losers", "With news"] as const;
export default function MovementBoard({ stock, groups, loading, tools, lead, newsStatus }: {
  stock: boolean; groups: Movements; loading: boolean; tools: ReactNode; lead?: HomeAttentionEntry;
  newsStatus: "ready" | "loading" | "partial" | "unavailable";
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
  const matches = {
    "All moves": ranked, Gainers: ranked.filter(row => row.percent > 0),
    Losers: ranked.filter(row => row.percent < 0), "With news": ranked.filter(row => row.report),
  };
  const rows = matches[filter];
  const comparison = next !== period && rows.some(row => groups[next].has(row.id));
  const source = ranked.find(row => row.at === latest)?.source;
  const stamp = Number.isFinite(latest) ? period === "session" ? sessionDay(latest) + " · vs prior close" : "Latest " + clock(latest) : null;
  const headline = filter === "All moves" ? lead : undefined;
  const newsUnavailable = newsStatus === "loading" || newsStatus === "unavailable";
  return <section className="mv-board" aria-label="Movement scanner">
    <header>
      <h1>{stock ? "Stock" : "Crypto"} movers</h1>
      {tools}
    </header>
    <div className="mv-subhead">
      <p>{!stamp ? (loading ? "Checking moves…" : "No moves in this window") :
        <>{source === "CoinGecko" ? <a href="https://www.coingecko.com/" target="_blank" rel="noreferrer">CoinGecko</a> : source} · {stamp}</>}
        {newsStatus === "partial" && " · Partial news coverage"}
        {newsStatus === "unavailable" && " · News unavailable"}</p>
      {available.length > 0 && <div className="mv-period" role="group" aria-label="Change window">
        {periods.map(p => <button key={p} type="button" disabled={!available.includes(p) && p !== period}
          aria-pressed={p === period} onClick={() => {setPicked(p); setLimit(8);}}>
          {windows[p]}</button>)}
      </div>}
    </div>
    <div className="mv-filters" role="group" aria-label="Filter moves">
      {filters.map(label => <button type="button" key={label} aria-pressed={filter === label}
        onClick={() => {setFilter(label);setLimit(8);}}>
        {label}
        <strong>
          {(!ranked.length || (label === "With news" && newsUnavailable && !matches[label].length)) ? "—" : matches[label].length}
        </strong>
      </button>)}
    </div>
    <SignalHeadline entry={headline}/>
    {rows.length ? <>
      <div className="mv-columns mv-labels" aria-hidden="true" data-compare={comparison}>
        <span>{stock ? "Stock" : "Coin"}</span>
        <span>{period === "recent" ? "Change" : windows[period]}</span>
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
              <span className="mv-primary">
                <Change row={row}/>
                {period === "recent" && <small>{moveWindow(row)}</small>}
              </span>
              {comparison && <span className="mv-context" data-move={context ? tone(context.percent) : undefined}>
                {context ? percentMove(context.percent) : "—"}</span>}
              <ChevronRight className="mv-go" size={16}/>
            </Link>
            {(!headline || row.id !== headline.beat_id) && <News row={row}/>}
          </li>;
        })}
      </ol>
      {limit < rows.length && <button type="button" className="mv-more" onClick={()=>setLimit(n=>n+12)}>Show more <ChevronDown size={16}/></button>}
      <p className="mv-note">{period === "recent" ? "Ranked by absolute change over the minutes shown." :
        period === "session" ? "Latest available session, measured against the previous close." : "Ranked by absolute change across fresh observations."}
        {matches["With news"].length > 0 && " TypeSafe AI matches the reporting to each asset. The cause of a move may be unknown."}</p>
    </> : <div className="mv-empty" role="status">{loading ? "Looking for moves…" :
      filter === "With news" && newsUnavailable ? "News matches are unavailable right now." :
      filter === "With news" ? "No moves with matching TypeSafe AI news in this window." :
      filter !== "All moves" ? "No " + filter.toLowerCase() + " in this window." : "No fresh moves in this window."}
      <a href="#market-attention">See market attention <ArrowUpRight size={14}/></a></div>}
  </section>;
}

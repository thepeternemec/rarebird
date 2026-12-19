"use client";

import { useEffect, useId, useState } from "react";
import { ArrowUpRight, ChevronRight, ChevronLeft, ChartNoAxesCombined, Flame } from "lucide-react";
import type { HyperliquidPublicPerp as Perp } from "@rarebird/api";
import { marketVolume, openPolymarketMarkets, POLYMARKET_SNAPSHOT_MS } from "@/lib/home-polymarket";
import { hyperliquidAt, hyperliquidWorkspaceHref, marketUrlSearch, polymarketSelectionKey } from "@/lib/market-workspace";
import { workspaceAssetHref } from "@/lib/workspace-links";
import type { VenueSnapshot } from "./home-polymarket-feed";
import CryptoMark from "./crypto-mark";
import ShareDiscovery from "./share-discovery";
import "./discovery-desk.css";

type Measure = "mark_price" | "open_interest";
const clock = (at: number) => new Date(at).toISOString().slice(11,16);
const number = (v: number, precision: number) => v.toLocaleString("en-US", { minimumFractionDigits:precision, maximumFractionDigits:precision });
const price = (v: number) => "$" + number(v, v < 100 ? 3 : 2);
const move = (v: number) => (v > 0 ? "+" : "") + number(v, Math.abs(v) < .01 && v !== 0 ? 3 : 2) + "%";
const tone = (v: number | null) => v == null || !v ? "flat" : v > 0 ? "up" : "down";

function seriesFor(perp: Perp, key: Measure) {
  const end = Date.parse(perp.observed_at);
  const rows = new Map<number, number>();
  for (const point of (Array.isArray(perp.mark_history) ? perp.mark_history.slice(-8) : [])) {
    const at = Date.parse(point?.observed_at), value = point?.[key];
    if (at > end - 70 * 60_000 && at <= end && Number.isFinite(value) && (key === "mark_price" ? value > 0 : value >= 0)) rows.set(at,value);
  }
  rows.set(end,perp[key]);
  return [...rows].sort(([a],[b]) => a-b).map(([at,value]) => ({at,value}));
}

/** X is receipt time. Only actual saved marks are plotted or selectable. */
function Trace({ perp, field = "mark_price", mini = false }: { perp: Perp; field?: Measure; mini?: boolean }) {
  const id = useId().replace(/:/g,"");
  const [hover, setHover] = useState<number | null>(null);
  const rows = seriesFor(perp,field);
  const first = rows[0]!, last = rows[rows.length-1]!;
  if (rows.length < 2) return mini ? null : <div className="dd-wait"><ChartNoAxesCombined size={25} />Waiting for another observation</div>;
  const high = Math.max(...rows.map(p=>p.value)), low = Math.min(...rows.map(p=>p.value));
  const pad = (high-low)*.12 || Math.max(.01,high*.001);
  const min = low-pad, max = high+pad;
  const points = rows.map(r=>({...r,x:(r.at-first.at)/(last.at-first.at)*100, y:(max-r.value)/(max-min)*100}));
  const path = points.map((p,i)=>(i?"L":"M")+p.x.toFixed(3)+" "+p.y.toFixed(3)).join(" ");
  const point = hover === null ? null : points[hover];
  const format = (v:number) => field === "open_interest" ? number(v,1) : price(v);
  const digits = Math.max(0, Math.min(5,Math.ceil(-Math.log10((max-min)/4))+1));
  const summary = `${perp.ticker} ${field==="mark_price"?"mark price":"open interest"} from ${format(first.value)} to ${format(last.value)}, ${clock(first.at)} to ${clock(last.at)} UTC`;
  function closest(x: number) {
    return points.reduce((best,p,i)=>Math.abs(p.x-x)<Math.abs(points[best]!.x-x)?i:best,0);
  }
  return <div className={mini ? "dd-mini" : "dd-plot"} data-line={tone(last.value-first.value)}>
    <div className="dd-plane" role={mini ? undefined : "img"} aria-label={mini ? undefined : summary} aria-hidden={mini || undefined}
      tabIndex={mini?undefined:0} onPointerLeave={()=>setHover(null)} onBlur={()=>setHover(null)}
      onPointerDown={mini ? undefined : e=>{const box=e.currentTarget.getBoundingClientRect();setHover(closest(100*(e.clientX-box.left)/box.width));}}
      onPointerMove={mini ? undefined : e=>{const box=e.currentTarget.getBoundingClientRect();setHover(closest(100*(e.clientX-box.left)/box.width));}}
      onKeyDown={mini ? undefined : e=>{
        if(e.key==="Escape") setHover(null);
        if(e.key==="ArrowLeft"||e.key==="ArrowRight"){
          e.preventDefault();
          setHover(Math.max(0,Math.min(points.length-1,(hover??points.length-1)+(e.key==="ArrowLeft"?-1:1))));
        }
      }}>
      {!mini && [0,1,2,3,4].map(level=><div key={level} className="dd-gridline" style={{top:level*25+"%"}}><span>{field==="mark_price"?"$":""}{number(max-(max-min)*level/4,digits)}</span></div>)}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" focusable="false" aria-hidden="true">
        <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".24"/><stop offset="1" stopColor="currentColor" stopOpacity=".012"/>
        </linearGradient></defs>
        <path d={path+" L100 100 L0 100 Z"} fill={`url(#${id})`} />
        <path d={path} fill="none" stroke="currentColor" vectorEffect="non-scaling-stroke" strokeWidth={mini ? 1.6 : 2.5} strokeLinejoin="round" strokeLinecap="round"/>
      </svg>
      {!mini && <>
        {[0,1,2,3].map(i=><span key={i} className="dd-time" style={{left:i/3*100+"%"}}>{clock(first.at+(last.at-first.at)*i/3)}</span>)}
        {points.slice(0,-1).map(p=><i className="dd-sample" key={p.at} style={{left:p.x+"%",top:p.y+"%"}}/>)}
        <i className="dd-dot" style={{top:(point??points[points.length-1]!).y+"%",left:(point?.x??100)+"%"}}/>
        {point && <><div className="dd-cross" style={{left:point.x+"%"}}/>
          <div className="dd-tip" style={{left:`clamp(64px, ${point.x}%, 100% - 64px)`}}>{format(point.value)}<small>{clock(point.at)} UTC</small></div></>}
      </>}
    </div>
  </div>;
}

function Delta({perp}: {perp:Perp}) {
  const samples = seriesFor(perp, "mark_price");
  const baseline = samples[0]!, last = samples[samples.length-1]!;
  // The change and the sparkline should describe the same interval.
  const delta = samples.length > 1 && baseline.value > 0 ? (last.value/baseline.value-1)*100 : perp.move_percent;
  const seconds = samples.length > 1 ? (last.at-baseline.at)/1000 : perp.move_window_seconds;
  if (delta == null || !Number.isFinite(delta) || !seconds) return null;
  return <span className="dd-delta" data-move={tone(delta)}>{move(delta)} <small>{Math.round(seconds/60)}m</small></span>;
}

export default function DiscoveryDesk({board,now,loading,target}:{target?:{ticker:string}|null;board:VenueSnapshot | null;now:number;loading:boolean}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [field,setField] = useState<Measure>("mark_price");
  useEffect(() => {
    if (target) {
      setSelected(target.ticker);
      setField("open_interest");
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const ticker = params.get("perp");
    if (ticker && ["BTC", "ETH", "HYPE", "SOL"].includes(ticker)) {
      setSelected(ticker);
      setField(params.get("metric") === "open_interest" ? "open_interest" : "mark_price");
    }
  }, [target]);
  const venue = hyperliquidAt(board?.hyperliquid??null,now);
  const perps = (venue?.perps??[]).filter(p=>p && ["BTC","ETH","SOL","HYPE"].includes(p.ticker) &&
    Number.isFinite(p.mark_price) && p.mark_price>0 && Number.isFinite(p.open_interest) && Number.isFinite(p.funding_rate) &&
    Date.parse(p.observed_at)<=now && now-Date.parse(p.observed_at)<12*60_000)
    .sort((a,b)=>b.day_notional_volume-a.day_notional_volume);
  const asset = perps.find(p=>p.ticker===(selected ?? "BTC")) ?? perps[0];
  const missing = !loading && selected && asset?.ticker !== selected
    ? <p role="status" className="dd-unavailable">The {selected} chart is unavailable in this snapshot.</p> : null;
  if (!asset) return loading ? <div className="dd-loading" aria-label="Loading market prices" role="status"/> : missing;
  const markets = board && !board.polyFailed && now-board.loadedAt<POLYMARKET_SNAPSHOT_MS && board.loadedAt<=now
    ? openPolymarketMarkets(board.markets,now) : [];
  const matches = markets.filter(m=>{
    const words=m.question.toLowerCase().split(/[^a-z0-9]+/);
    return (words.includes(asset.ticker.toLowerCase()) || words.includes(asset.label.toLowerCase()))
      && !/\b(?:bitcoin cash|wrapped bitcoin|ethereum classic)\b/i.test(m.question);
  }).sort((a,b)=>(b.volume_24h??0)-(a.volume_24h??0));
  const hip = venue?.contracts.find(c=>c.beat_id===asset.beat_id && c.quote && Number.isFinite(c.quote.midpoint_cents));
  // Prefer an active two-sided question over one already trading near an endpoint.
  const contested = matches.filter(m => m.outcomes[0]!.price >= .05 && m.outcomes[0]!.price <= .95);
  const related = (contested.length ? contested : matches).slice(0,hip ? 1 : 2).map(m=>({
    href:"/app/markets?"+marketUrlSearch({venue:"polymarket",contract:polymarketSelectionKey(m.id),side:0,q:""})+"#market-research",
    question:m.question, name:"Polymarket", side:m.outcomes[0]!.name, cents:m.outcomes[0]!.price*100
  }));
  if (hip?.quote) related.push({href:hyperliquidWorkspaceHref(hip), question:hip.question, name:"Hyperliquid",side:"Yes",cents:hip.quote.midpoint_cents});
  function step(delta:number) {
    setSelected(perps[(perps.indexOf(asset!)+delta+perps.length)%perps.length]!.ticker);
  }
  return <>{missing}<section className="dd-layout" aria-label="Crypto market overview">
    <article className="dd-main">
      <header className="dd-heading">
        <a href={workspaceAssetHref(asset.beat_id)}><CryptoMark ticker={asset.ticker}/><h2>{asset.label}</h2><span>{asset.ticker}</span><b>Perp</b></a>
        <div className="dd-controls">
          <ShareDiscovery key={asset.ticker + field} compact view={{
            subject: `${asset.ticker} perp`, kind: "chart",
            path: `/app?perp=${encodeURIComponent(asset.ticker)}&metric=${field}`,
            description: `Hyperliquid · ${field === "mark_price" ? "Mark price " + price(asset.mark_price) : "Open interest " + number(asset.open_interest, 2) + " " + asset.ticker} · ${new Date(asset.observed_at).toISOString().slice(0, 16).replace("T", " ")} UTC`
          }} />
          {perps.length > 1 && <>
            <button type="button" aria-label="Previous asset" onClick={()=>step(-1)}><ChevronLeft size={17}/></button>
            <button type="button" aria-label="Next asset" onClick={()=>step(1)}><ChevronRight size={17}/></button>
          </>}
        </div>
      </header>
      <div className="dd-left">
        <div className="dd-quote"><strong>{price(asset.mark_price)}</strong><Delta perp={asset}/></div>
        <dl><div><dt>24h volume</dt><dd>{marketVolume(asset.day_notional_volume)}</dd></div><div><dt>Funding / 1h</dt><dd>{number(asset.funding_rate*100,4)}%</dd></div></dl>
        {related.length ? <div className="dd-contracts">{related.map(r=><a href={r.href} key={r.href}>
          <div><small data-venue={r.name}>{r.name}</small><strong>{r.question}</strong></div>
          <span>{Number(r.cents.toFixed(2))}¢<small>{r.side}</small></span>
        </a>)}</div> : <a className="dd-more" href={"/app/markets?q="+encodeURIComponent(asset.ticker)}>Find {asset.ticker} markets <ArrowUpRight size={15}/></a>}
      </div>
      <div className="dd-chart">
        <div className="dd-range">
          <button type="button" aria-pressed={field==="mark_price"} onClick={()=>setField("mark_price")}>Mark price</button>
          <button type="button" aria-pressed={field==="open_interest"} onClick={()=>setField("open_interest")}>Open interest</button>
        </div>
        <Trace key={asset.ticker+field} perp={asset} field={field}/>
        <div className="dd-source"><CryptoMark ticker="HYPE"/> Hyperliquid · {clock(Date.parse(asset.observed_at))} UTC{field==="open_interest" && " · "+asset.ticker}</div>
      </div>
    </article>
    {perps.length > 1 && <aside className="dd-rail">
      <header><h2><Flame size={20} aria-hidden="true" />Top perps</h2><span>By 24h volume</span></header>
      <div className="dd-rank">
        {perps.map(p=><button type="button" key={p.ticker} aria-label={`Show ${p.label} perpetual${p.label===asset.label?", selected":""}`} aria-pressed={p===asset} onClick={()=>setSelected(p.ticker)}>
          <CryptoMark ticker={p.ticker}/>
          <span className="dd-name"><strong>{p.ticker}</strong><small>{marketVolume(p.day_notional_volume)}</small></span>
          <Trace perp={p} mini/>
          <span className="dd-right"><strong>{price(p.mark_price)}</strong><Delta perp={p}/></span>
        </button>)}
      </div>
      <a className="dd-market-link" href="/app/crypto">All crypto assets <ChevronRight size={16}/></a>
    </aside>}
  </section></>;
}

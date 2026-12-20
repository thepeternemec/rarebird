"use client";

import { useEffect, useId, useState } from "react";
import { Activity, ArrowUpRight, ChevronDown, ChevronRight, Clock3, Newspaper, Star, Waves } from "lucide-react";
import { clock, money, rounded, signed, type NewsLead, type Reaction } from "@/lib/market-reactions";
import type { OpeningCandidate } from "@/lib/prediction-openings";
import { workspaceAssetHref } from "@/lib/workspace-links";
import CryptoMark from "./crypto-mark";
import ShareDiscovery from "./share-discovery";

const formatDate=(at:number)=>new Date(at).toLocaleDateString("en-US",{timeZone:"UTC",month:"short",day:"numeric"});
const move=(n:number,suffix="%")=><span className="mp-move" data-direction={Math.sign(rounded(n))}>{signed(n)}{suffix}</span>;
const cents=(n:number)=>rounded(n)+"¢";
const coinNames:Record<string,string>={BTC:"Bitcoin",ETH:"Ethereum",SOL:"Solana",HYPE:"Hyperliquid"};
type Point = { at: number; value: number };

function Trace({data,start,end,selected,news,secondary=false}:{
  data:Point[]; start:number; end:number; selected?:number; news?:number; secondary?:boolean;
}) {
  const id=useId();
  const values=data.map(p=>p.value);
  const low=Math.min(...values),high=Math.max(...values);
  const x=(t:number)=>6+408*(t-start)/(end-start);
  const y=(v:number)=>high===low?27:46-(v-low)/(high-low)*38;
  const points=data.map(p=>`${x(p.at)},${y(p.value)}`).join(" ");
  const first=data[0]!,last=data.at(-1)!;
  return <svg className={secondary?"mp-trace mp-other":"mp-trace"} viewBox="0 0 420 55" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
      <stop stopColor="currentColor" stopOpacity=".23"/><stop offset="1" stopColor="currentColor" stopOpacity=".01"/>
    </linearGradient></defs>
    {[10,27,45].map(n=><path key={n} d={`M6 ${n}h408`} stroke="var(--desk-line)" opacity=".55" strokeDasharray="2 4"/>)}
    {data.length>=3 && <polygon points={`${x(first.at)},55 ${points} ${x(last.at)},55`} fill={`url(#${id})`}/>}
    <polyline points={points} fill="none" stroke="currentColor" strokeLinejoin="round" strokeLinecap="round"
      strokeDasharray={data.length===2?"5 5":undefined} strokeWidth="2" vectorEffect="non-scaling-stroke"/>
    {news!=null && <line x1={x(news)} x2={x(news)} y1="0" y2="55" stroke="var(--mp-gold)" strokeWidth="1.5" strokeDasharray="3 3"/>}
    {selected!==undefined && <line x1={x(selected)} x2={x(selected)} y1="0" y2="55" stroke="var(--desk-text)" opacity=".75"/>}
    {data.map(p=><circle key={p.at} cx={x(p.at)} cy={y(p.value)} r={p.at===selected||p===last?4.6:2.9} fill="currentColor" stroke="var(--desk-card)" strokeWidth="1.4"/>)}
  </svg>;
}

function Chart({r}:{r:Reaction}) {
  const [picked,setPicked]=useState<number|null>(null);
  const ticks=r.perp.values, quote=r.quote;
  const start=ticks[0]!.at,end=r.last.at;
  const tick=ticks.find(v=>v.at===picked), yes=tick && quote?.history.find(v=>v.markAt===tick.at);
  const newsTime=Date.parse(r.news?.item.published_at??"");
  const marker=newsTime>=start && newsTime<=end ? newsTime : undefined;
  const price=ticks.map(v=>({at:v.at,value:v.price}));
  const paired=!!quote && quote.history.length>=3;
  const lower=paired ? quote.history.map(v=>({at:v.markAt,value:v.yes})) : ticks.map(v=>({at:v.at,value:v.contracts}));
  const formatInterest=(v:number)=>v.toLocaleString("en-US",{maximumFractionDigits:2});
  const secondary=tick ? paired ? yes ? cents(yes.yes) : "No sample" : formatInterest(tick.contracts) : null;
  const label=`${clock(tick?.at??end)} UTC · ${money(tick?.price??r.last.price)} · ${paired?"Yes":"Open interest"} ${secondary??(paired?cents(quote.yes):formatInterest(r.last.contracts))}`;
  return <figure className="mp-chart" aria-label="Market history. Each line uses its own scale.">
    <div className="mp-numbers">
      <div><small>Perp price</small><strong>{money(r.last.price)}</strong>{move(r.price)}</div>
      {quote && <div><small>Yes {quote.venue==="Hyperliquid"?"mid":"price"}</small>
        <strong>{cents(quote.yes)}</strong>
        {quote.points!=null?move(quote.points," pp"):<span>Latest book</span>}</div>}
      <div><small>Open interest</small><strong>{move(r.oi)}</strong>
        <span>{r.minutes} min</span></div>
    </div>
    <div className="mp-plot">
      <div><span>Price</span><Trace data={price} start={start} end={end} selected={picked??undefined} news={marker}/></div>
      <div><span>{paired?"Yes":"OI"}</span><Trace data={lower} start={start} end={end} selected={picked??undefined} news={marker} secondary/></div>
      <input type="range" min="0" max={ticks.length-1} aria-label={r.ticker+" reaction timeline"} aria-valuetext={label}
        value={tick?ticks.indexOf(tick):ticks.length-1}
        onFocus={()=>setPicked(end)} onBlur={()=>setPicked(null)} onPointerUp={()=>setPicked(null)} onPointerCancel={()=>setPicked(null)}
        onChange={e=>setPicked(ticks[e.currentTarget.valueAsNumber]!.at)}/>
    </div>
    <figcaption>{tick ? <b className="mp-cursor">{label.replace("Open interest","OI")}</b> : <>
      <span>{clock(start)}</span>
      {marker!=null ? <b className="mp-event">News {clock(marker)}</b> : <span>{r.perp.minutes} min history</span>}
      <span>{clock(end)} UTC</span>
    </>}</figcaption>
  </figure>;
}

function Story({r}:{r:Reaction}) {
  const news=r.news;
  if (!news) return null;
  return <a className="mp-story" href={news.item.url} target="_blank" rel="noopener noreferrer">
    <span><Newspaper size={14}/>{news.item.source} · {clock(Date.parse(news.item.published_at))} UTC · {news.since?"Source":news.phase==="inside"?"In window":"Related news"}<ArrowUpRight size={14}/></span>
    {r.title!==news.item.title && <strong>{news.item.title}</strong>}
    {news.phase==="later" ? <span>Published after the last sample</span> : null}
  </a>;
}

function Spread({quote:q}:{quote:NonNullable<Reaction["quote"]>}) {
  const prior=q.history.at(-2);
  if (!prior || q.points==null) return null;
  const min=Math.min(q.bid,prior.yes), max=Math.max(q.ask,prior.yes);
  const x=(value:number)=>`${4+92*(value-min)/(max-min)}%`;
  return <figure className="mp-spread" aria-label="Previous midpoint compared with the current Yes spread">
    <div><span>Prior mid <b>{cents(prior.yes)}</b></span><span>Current mid <b>{cents(q.yes)}</b></span></div>
    <div aria-hidden="true">
      <i style={{left:x(q.bid),width:`${92*(q.ask-q.bid)/(max-min)}%`}}/>
      <b style={{left:x(prior.yes)}}/><b style={{left:x(q.yes)}}/>
    </div>
    <figcaption>Shaded range · Bid {cents(q.bid)} to ask {cents(q.ask)}</figcaption>
  </figure>;
}

function Explanation({r}:{r:Reaction}) {
  const q=r.quote;
  const prior=q?.history.at(-2);
  return <details className="mp-proof">
    <summary>Show the math <ChevronDown size={16}/></summary>
    <div>
      {r.news && <p>{r.watch}</p>}
      <p>Hyperliquid perp from {clock(r.first.at)} to {clock(r.last.at)} UTC. The mark went from {money(r.first.price)} to {money(r.last.price)}. Open interest in {r.ticker} changed by {signed(r.oi)}%.</p>
      {q && <>
        {q.venue==="Polymarket" ?
          <p>Polymarket updated this market at {clock(q.at)} UTC. The two clocks can differ by up to five minutes. This market settles on the Binance {r.ticker}/USDT one-minute close at noon ET.</p> :
          <p>{prior && q.points!=null && `The Yes midpoint went from ${cents(prior.yes)} to ${cents(q.yes)} from ${clock(prior.at)} to ${clock(q.at)} UTC. `}This market settles on the Hyperliquid perp mark at expiry.</p>}
        {q.band && <p>For the same close, subtract the <a href={q.band.upperHref}>{money(q.band.upper)} Yes price</a> ({cents(q.band.upperYes*100)}) from the <a href={q.band.lowerHref}>{money(q.band.lower)} Yes price</a> ({cents(q.band.lowerYes*100)}).
          {" "}That gives {cents(q.band.implied*100)} for a close above {money(q.band.lower)} and at or below {money(q.band.upper)}. The two books imply {cents(q.band.bid*100)}–{cents(q.band.ask*100)} before fees.</p>}
        <Spread quote={q}/>
        <p>{!prior || q.points==null ? `Yes bid ${cents(q.bid)} · Ask ${cents(q.ask)} · ` : ""}Spread {cents(r.spread)}. The last displayed price may differ from the price you can trade.</p>
      </>}
      <p>Each chart has its own scale. Dots show saved observations. The lines connect samples, so they can miss moves in between.</p>
      {r.news ? <p>{r.news.since?"The comparison begins with the first paired snapshot after publication.":"The article is background on the same asset."} Timing alone cannot establish cause.
        {r.news.item.scores && ` Jev scored novelty ${Math.round(100*r.news.item.scores.novelty)}/100 and materiality ${Math.round(100*r.news.item.scores.materiality)}/100.`}</p> :
        <p>No matched article in the current reporting window. This signal uses market data alone.</p>}
    </div>
  </details>;
}

function Signal({r,saved,watch}:{r:Reaction; saved:boolean; watch:()=>void}) {
  const q=r.quote;
  const name=coinNames[r.ticker]??r.ticker;
  const destination=q?.href??workspaceAssetHref(r.perp.id);
  const link=q?`${r.ticker} above ${money(q.strike)}?`:`${name} perpetual`;
  const time=clock(q?.at??r.last.at);
  const leadStory=r.news && (r.news.since || r.tag==="New report");
  return <article className="mp-focus" data-kind={r.kind}>
    <header>
      <CryptoMark ticker={r.ticker}/>
      <div className="mp-identity"><strong>{name}</strong><span>{q?.venue??"Hyperliquid"} · {time} UTC</span></div>
      <div className="mp-actions">
        <ShareDiscovery compact view={{subject:r.ticker+" pulse",kind:"chart",path:`/app?pulse=${encodeURIComponent(r.key)}`,
          description:`${r.title} · ${link} · ${formatDate(q?.at??r.last.at)} ${time} UTC. ${r.read}`}}/>
        {r.watchTarget && <button type="button" aria-label={`${saved?"Remove":"Save"} ${r.ticker}${r.watchTarget.kind==="crypto"?"":" market"} ${saved?"from":"to"} watchlist`} aria-pressed={saved} onClick={watch}>
          <Star size={18} fill={saved?"currentColor":"none"}/></button>}
      </div>
    </header>
    <div className="mp-brief">
      <div className="mp-tag"><Activity size={15}/>{r.tag}<span>·</span>{r.kind==="range" && q ? `${clock(q.ends)} UTC close` : r.news?.since ? `${Math.round((r.news.since.to-r.news.since.from)/60000)} min` : `${r.minutes} min`}</div>
      <h2>{r.title}</h2>
      {leadStory && <Story r={r}/>}
      <p>{r.read}</p>
      <a className="mp-contract" href={destination}><span>{link}</span>{q && <small>{formatDate(q.ends)} · {clock(q.ends)} UTC</small>}<ArrowUpRight size={16}/></a>
    </div>
    <Chart r={r}/>
    <div className="mp-below">
      {r.news ? !leadStory && <Story r={r}/> : <p className="mp-watch"><strong>Watch next</strong> {r.watch}</p>}
      <div className="mp-bottom">
        <Explanation r={r}/>
        <a className="mp-open" href={destination}>{q?"Open market":"View "+r.ticker}<ArrowUpRight size={16}/></a>
      </div>
    </div>
  </article>;
}

function ReportSignal({lead,saved,watch}:{lead:NewsLead; saved:boolean; watch:()=>void}) {
  const {watchTarget:asset,report,pairing}=lead;
  return <article className="mp-focus mp-report">
    <header>
      <CryptoMark ticker={lead.ticker}/>
      <div className="mp-identity"><strong>{asset.subjectName}</strong><span>{lead.ticker} · {clock(Date.parse(report.published_at))} UTC</span></div>
      <div className="mp-actions">
        <ShareDiscovery compact signal={asset}/>
        <button type="button" aria-label={`${saved?"Remove":"Save"} ${lead.ticker} ${saved?"from":"to"} watchlist`} aria-pressed={saved} onClick={watch}>
          <Star size={18} fill={saved?"currentColor":"none"}/></button>
      </div>
    </header>
    <div className="mp-brief">
      <div className="mp-tag"><Newspaper size={15}/>{lead.tag}</div>
      <h2>{report.title}</h2>
      <a className="mp-source" href={report.url} target="_blank" rel="noopener noreferrer">{report.source} <ArrowUpRight size={14}/></a>
    </div>
    <div className="mp-check"><b>Watch next</b><p>{lead.next}</p>
      <span>{pairing
        ? `Samples through ${pairing.time} UTC show a price range under 0.5%. Odds on ${pairing.venue} varied by less than 2 points.`
        : "No paired price and odds samples for this report yet."}</span></div>
    <div className="mp-bottom">
      <details className="mp-proof"><summary>Why it’s here <ChevronDown size={16}/></summary>
        <div><p>Jev rated this report {Math.round(report.scores!.novelty*100)}/100 for novelty and {Math.round(report.scores!.materiality*100)}/100 for materiality. These scores describe the reporting. The market may already have reacted.</p></div>
      </details>
      <a className="mp-open" href={asset.href}>View {lead.ticker}<ArrowUpRight size={16}/></a>
    </div>
  </article>;
}

export default function MarketPulse({rows,saved,watch,coverage}:{
  rows:(Reaction | NewsLead)[]; saved:Set<string>; watch:(row:OpeningCandidate)=>void; coverage:string
}) {
  const [choice,choose]=useState("");
  useEffect(()=>{
    const key=new URLSearchParams(location.search).get("pulse");
    if (key) choose(key);
  },[]);
  const pick=rows.find(r=>r.key===choice);
  const current=pick??rows[0];
  if (!current) return null;
  const target=current.watchTarget;
  const actions={saved:!!target && saved.has(target.id),watch:()=>{if(target)watch(target);}};
  return <section className="mp-wrap" aria-label="Market reactions">
    <aside className="mp-queue">
      <header><Waves size={19}/><h2>Signal feed</h2><span>{rows.length}</span></header>
      {choice && !pick && <p role="status">That signal expired. Showing the latest available.</p>}
      <div className="mp-list" role="group" aria-label="Choose a signal">
        {rows.map(r=><button type="button" key={r.key} aria-pressed={r===current}
          onClick={e=>{choose(r.key);e.currentTarget.scrollIntoView({block:"nearest",inline:"nearest"});}}>
          <CryptoMark ticker={r.ticker}/>
          {"report" in r ? <>
            <div className="mp-symbol"><strong>{r.ticker}</strong><small>News</small></div>
            <div className="mp-hint"><b>{r.tag}</b><small>{clock(Date.parse(r.report.published_at))} UTC</small></div>
          </> : <>
          <div className="mp-symbol"><strong>{r.ticker}</strong><small>{r.quote?.venue??"Perp"}</small></div>
          <div className="mp-hint"><b>{r.tag}</b><small>{r.quote?.band?<>Range {cents(100*r.quote.band.implied)}</>:r.quote?.points!=null?<>Yes {move(r.quote.points," pp")}</>:<>Perp {move(r.price)}</>}</small></div>
          </>}
          <ChevronRight size={16}/>
        </button>)}
      </div>
      <footer><Clock3 size={14}/>{coverage}<a href="#openings">All reports <ChevronDown size={14}/></a></footer>
    </aside>
    {"report" in current ? <ReportSignal key={current.key} lead={current} {...actions}/> :
      <Signal key={current.key} r={current} {...actions}/>}
  </section>;
}

"use client";

import { useEffect, useState } from "react";
import { Activity, ArrowUpRight, ChevronDown, ChevronRight, Clock3, Newspaper, Star, Waves } from "lucide-react";
import { clock, money, rounded, signed, type NewsLead, type Reaction } from "@/lib/market-reactions";
import type { OpeningCandidate } from "@/lib/prediction-openings";
import { workspaceAssetHref } from "@/lib/workspace-links";
import CryptoMark from "./crypto-mark";
import Chart from "./reaction-chart";
import ShareDiscovery from "./share-discovery";

const formatDate=(at:number)=>new Date(at).toLocaleDateString("en-US",{timeZone:"UTC",month:"short",day:"numeric"});
const move=(n:number,suffix="%")=><span className="mp-move" data-direction={Math.sign(rounded(n))}>{signed(n)}{suffix}</span>;
const cents=(n:number)=>rounded(n)+"¢";
const coinNames:Record<string,string>={BTC:"Bitcoin",ETH:"Ethereum",SOL:"Solana",HYPE:"Hyperliquid"};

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
      {r.perp.minuteCloses && <p>The price line shows completed one-minute Hyperliquid trade closes. The perp mark above is a separate reference price used for signal calculations.</p>}
      <p>Bars show saved observations. Odds and open interest can change between checks.</p>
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
        ? pairing.minute?.description ?? `Samples through ${pairing.time} UTC show a price range under 0.5%. Odds on ${pairing.venue} varied by less than 2 points.`
        : lead.priceWatch?.description ?? "No paired price and odds samples for this report yet."}</span></div>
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
    if (key) {
      choose(key);
      document.getElementById("market-reactions")?.scrollIntoView({block:"start"});
    }
  },[]);
  const pick=rows.find(r=>r.key===choice);
  const current=pick??rows[0];
  if (!current) return null;
  const target=current.watchTarget;
  const actions={saved:!!target && saved.has(target.id),watch:()=>{if(target)watch(target);}};
  return <section className="mp-wrap" id="market-reactions" aria-label="Market reactions">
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

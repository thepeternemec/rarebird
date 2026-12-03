"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { MarketSpotlightResponseSchema, type MarketSpotlightResponse } from "@rarebird/contracts";
import { workspaceAssetHref } from "@/lib/workspace-links";
import { API_BASE } from "./content";
import "./market-spotlight.css";
const percent=(n:number)=>`${n>0?"+":""}${n.toFixed(2)}%`;
const horizon={"5m":"5 min","1h":"1 hour","24h":"24 hours",prior_close:"vs prior close"};
export function MarketSpotlightPanel({data,now,failed=false,loading=false,asset="equity"}:{data:MarketSpotlightResponse|null;now:number;failed?:boolean;loading?:boolean;asset?:"equity"|"crypto"}){
  const usable=!failed&&data&&Date.parse(data.valid_until)>now&&data.status!=="unavailable"?data:null;
  return <section className="ms-panel" aria-label="Market spotlight" aria-busy={loading}>
    <header><div><h2>Market spotlight <span>{(data?.asset??asset)==="crypto"?"Crypto":"Stocks"}</span></h2><p>Measured moves · TypeSafe reporting context</p></div><span role="status">{loading?"Reading…":failed?"Refresh unavailable":usable?`${horizon[usable.primary_horizon]} · ${usable.status}`:"No current snapshot"}</span></header>
    {usable ? <><div className="ms-lanes">{(["gainers","losers"] as const).map(lane=><section key={lane} aria-label={lane==="gainers"?"Gainers spotlight":"Losers spotlight"}><h3>{lane==="gainers"?"Gainers":"Losers"}</h3>{usable[lane].slice(0,3).map(row=><Link className="ms-row" key={row.beat_id} href={workspaceAssetHref(row.beat_id)} scroll={false}>
      <span><strong>{row.ticker}</strong><small>{row.interpretation==="unexplained_move"?"Move without scored reporting":"Scored reporting available"}</small></span><span><b>{percent(row.change_percent)}</b><small>{horizon[row.horizon]}</small></span>
      <span className="ms-context">{row.context_change_percent===null?"Context unavailable":`${horizon[row.context_horizon]}: ${percent(row.context_change_percent)}`} · spotlight {row.score.toFixed(1)}/100</span>
      <time dateTime={row.observed_at}>{row.source} · {new Date(row.observed_at).toLocaleTimeString(undefined,{hour:"2-digit",minute:"2-digit",timeZoneName:"short"})}</time>
    </Link>)}{!usable[lane].length&&<p className="ms-empty">No fresh measured {lane} in covered data.</p>}</section>)}
      <section aria-label="News attention watch"><h3>News to inspect <small>24h · gradual decay</small></h3>{usable.news_watch.slice(0,3).map(row=><Link className="ms-row" key={row.beat_id} href={workspaceAssetHref(row.beat_id)} scroll={false}><span><strong>{row.ticker}</strong><small>{row.evidence_clusters} evidence clusters</small></span><span><b>{row.score.toFixed(1)}</b><small>news index /100</small></span><span className="ms-context">{row.evidence[0]?.title}</span></Link>)}{!usable.news_watch.length&&<p className="ms-empty">No qualifying scored reporting in this window.</p>}</section>
    </div><p className="ms-coverage">{usable.coverage.eligible_movers}/{usable.coverage.market_candidates} eligible measured moves · {usable.coverage.short_term_candidates} short-term observations · {usable.coverage.stale_or_invalid} stale/invalid · news {usable.coverage.news_status}</p><details className="ms-method"><summary>Coverage and ranking method</summary><p>{usable.coverage.market_scope}</p><p>P = |move| / (|move| + scale). Spotlight = 100 × [P + (1−P) × (0.25N + 0.10ND)]. N = strongest accepted, deduplicated and decayed reporting; D = favorable/adverse directional support when scored. Missing model values remain unknown.</p><p>News half-life is 2–12h according to novelty × materiality; original publication time determines age. Returns use the labeled window; stock prior-close context is distinct from rolling 24h crypto change. Source context does not establish causality or a price forecast.</p><p>Scope: {usable.coverage.market_scope}. Normalization: {usable.coverage.normalization}, scale {usable.coverage.price_scale_percent.toFixed(3)}%. Ranked by attention score within each direction, among covered assets.</p></details></> : <p className="ms-empty">{loading?"Reading measured moves and stored TypeSafe evidence…":"A current snapshot is unavailable. Unknown or stale prices cannot establish current gainers and losers."}</p>}
  </section>;
}
export default function MarketSpotlight({asset,revision}:{asset:"equity"|"crypto";revision:number}){
  const [data,setData]=useState<MarketSpotlightResponse|null>(null),[failed,setFailed]=useState(false),[loading,setLoading]=useState(true),[now,setNow]=useState(0),[epoch,setEpoch]=useState(0);
  useEffect(()=>{
    if(!data)return;const remaining=Date.parse(data.valid_until)-Date.now();if(remaining<=0)return;
    const timer=window.setTimeout(()=>setEpoch(n=>n+1),Math.min(remaining+50,2147483647));return()=>clearTimeout(timer);
  },[data]);
  useEffect(()=>{
    let alive=true,active:AbortController|null=null;
    setData(null);setFailed(false);setLoading(true);
    async function read(){if(document.hidden||active)return;const request=new AbortController();active=request;setLoading(true);
      try{const response=await fetch(`${API_BASE}/v2/spotlight?asset=${asset}&limit=5`,{cache:"no-store",signal:AbortSignal.any([request.signal,AbortSignal.timeout(22000)])});const result=MarketSpotlightResponseSchema.parse(await response.json());if(!response.ok||result.asset!==asset)throw new Error();if(alive&&!request.signal.aborted){setData(result);setFailed(false);}}
      catch{if(alive&&!request.signal.aborted){setFailed(true);setData(null);}}
      finally{active=null;if(alive){setLoading(false);setNow(Date.now());}}
    }
    void read();const timer=window.setInterval(read,60000),clock=window.setInterval(()=>setNow(Date.now()),1000);document.addEventListener("visibilitychange",read);
    return()=>{alive=false;active?.abort();clearInterval(timer);clearInterval(clock);document.removeEventListener("visibilitychange",read);};
  },[asset,revision,epoch]);
  return <MarketSpotlightPanel data={data?.asset===asset?data:null} now={now||Date.now()} asset={asset} failed={failed} loading={loading}/>;
}

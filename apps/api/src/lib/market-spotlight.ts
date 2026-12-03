import { type MarketSpotlightResponse, type StockAttentionResponse, type SpotlightMover } from "@rarebird/contracts";
export type MoveObservation = {
  beat_id: string; ticker: string; label: string; price_usd: number; price_observed_at?: string; price_kind?: SpotlightMover["price_kind"]; observed_at: string; source: string; source_url: string;
  short_change_percent: number | null; context_change_percent: number | null; context_observed_at: string | null;
};
const valid = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
/** Price math is measured. Jev only supplies semantic context; this index is not a forecast or probability. */
export function marketSpotlight(observations: MoveObservation[], news: StockAttentionResponse, scope: string, unmatched = 0, now = Date.now(), limit = 5): MarketSpotlightResponse {
  const asset = news.asset, shortHorizon = asset === "crypto" ? "1h" : "5m", contextHorizon = asset === "crypto" ? "24h" : "prior_close";
  const unique = [...new Map([...observations].sort((a,b)=>Date.parse(a.observed_at)-Date.parse(b.observed_at)).map(o=>[o.beat_id,o])).values()];
  const contextFresh = (o:MoveObservation) => valid(o.context_change_percent) && Number.isFinite(Date.parse(o.context_observed_at??"")) && Date.parse(o.context_observed_at!)<=now && now-Date.parse(o.context_observed_at!)<=180000;
  const fresh = unique.filter(o => valid(o.price_usd) && o.price_usd > 0 && Number.isFinite(Date.parse(o.observed_at))
    && Date.parse(o.observed_at) <= now && now - Date.parse(o.observed_at) < (asset === "crypto" ? 180000 : 90000)
    && Number.isFinite(Date.parse(o.price_observed_at??o.observed_at)) && Date.parse(o.price_observed_at??o.observed_at)<=now && now-Date.parse(o.price_observed_at??o.observed_at)<(asset==="crypto"?180000:90000));
  // One horizon per list. Never mix a daily return with a five-minute or hourly return in a rank.
  const short = fresh.filter(o => valid(o.short_change_percent));
  const basis = short.length ? shortHorizon : contextHorizon;
  const covered = short.length ? short : fresh.filter(contextFresh);
  const magnitude = covered.map(o => Math.abs((short.length ? o.short_change_percent : o.context_change_percent)!)).sort((a,b)=>a-b);
  const median = magnitude.length ? magnitude.length % 2 ? magnitude[Math.floor(magnitude.length/2)]! : (magnitude[magnitude.length/2-1]! + magnitude[magnitude.length/2]!)/2 : 0;
  const floor = basis === "5m" ? .1 : basis === "1h" ? .5 : 1;
  const scale = magnitude.length >= 10 ? Math.max(floor, median) : floor;
  const ranked: SpotlightMover[] = [];
  for(const o of covered) {
    const change = (short.length ? o.short_change_percent : o.context_change_percent)!;
    if(change === 0) continue;
    const reporting = news.ranking.find(n=>n.beat_id===o.beat_id);
    // Reports published after the measured endpoint cannot explain the earlier move.
    const evidence = (reporting?.evidence.filter(e=>Date.parse(e.published_at)<=Date.parse(o.observed_at)) ?? []).sort((a,b)=>b.contribution-a.contribution);
    const strongest = evidence[0];
    const newsStrength = strongest?.contribution ?? null;
    // Direction and strength must belong to the same original, never borrowed across reports.
    const a=strongest?.positive_development_probability,b=strongest?.negative_development_probability;
    const alignment = valid(a)&&valid(b) ? change>0?a*(1-b):b*(1-a) : null;
    const priceStrength = Math.abs(change)/(Math.abs(change)+scale);
    const score = 100*(priceStrength+(1-priceStrength)*((newsStrength ?? 0)*.25+(newsStrength ?? 0)*(alignment ?? 0)*.10));
    ranked.push({rank:1,beat_id:o.beat_id,ticker:o.ticker,label:o.label,direction:change>0?"gainer":"loser",score,
      price_usd:o.price_usd,price_observed_at:o.price_observed_at??o.observed_at,price_kind:o.price_kind??"provider_reference",observed_at:o.observed_at,source:o.source,source_url:o.source_url,horizon:basis,change_percent:change,
      context_horizon:contextHorizon,context_change_percent:contextFresh(o)?o.context_change_percent:null,context_observed_at:contextFresh(o)?o.context_observed_at:null,
      market_strength:priceStrength,news_score:newsStrength===null?null:100*newsStrength,directional_support:alignment,
      interpretation:evidence.length?"move_with_reporting":"unexplained_move",evidence});
  }
  const lane=(direction: "gainer"|"loser")=>ranked.filter(r=>r.direction===direction).sort((a,b)=>b.score-a.score||Math.abs(b.change_percent)-Math.abs(a.change_percent)||a.beat_id.localeCompare(b.beat_id)).slice(0,limit).map((r,i)=>({...r,rank:i+1}));
  const gainers=lane("gainer"),losers=lane("loser");
  const deadlines=[now+60000,...[...gainers,...losers].flatMap(r=>[Date.parse(r.observed_at),Date.parse(r.price_observed_at)].map(at=>at+(asset==="crypto"?180000:90000)))];
  const expires=Math.min(...deadlines);
  const partial = news.status !== "ready" || !covered.length || unmatched>0 || fresh.length<observations.length;
  return {method:"market-spotlight-v1",asset,status:!covered.length&&news.status==="unavailable"?"unavailable":partial?"partial":ranked.length||news.ranking.length?"ready":"empty",
    generated_at:new Date(now).toISOString(),valid_until:new Date(expires).toISOString(),primary_horizon:basis,gainers,losers,news_watch:news.ranking.slice(0,limit),
    coverage:{market_scope:scope,market_candidates:observations.length,eligible_movers:ranked.length,stale_or_invalid:observations.length-fresh.length,unmatched_assets:unmatched,short_term_candidates:short.length,price_scale_percent:scale,normalization:magnitude.length>=10?"covered_median":"fixed_floor",news_status:news.status,news_coverage:news.coverage},
    limitations:[
      "Research spotlight, not a buy/sell signal, forecast, calibrated probability or evidence of trading performance. Gainers and losers are ranked separately by disclosed attention score within the covered universe.",
      "Primary horizon is 5m for stocks or 1h for crypto. If no valid short returns exist, the entire list uses the explicitly labeled prior-close/24h fallback. Stock prior-close context is not a rolling 24-hour return.",
      "P = |return_percent| / (|return_percent| + scale). Scale = max(horizon floor, median absolute covered return) with >=10 observations, otherwise the fixed floor: 0.1% (5m), 0.5% (1h), 1% (daily). This is covered-cross-section salience, not historical statistical unusualness.",
      "Score = 100 × [P + (1-P) × (0.25N + 0.10ND)]. N is the strongest accepted, deduplicated, decayed report contribution; D is favorable×(1-adverse) for gainers or adverse×(1-favorable) for losers. Missing judgments stay null and add no model evidence bonus.",
      "A matched report is context, not demonstrated causality or proof the news is unpriced. Reports published after the return endpoint add no explanation bonus; valence is the reported development, not a price forecast. Price-only moves remain visible as unexplained.",
      "News uses 24 hours of original publication history and a 2–12h half-life based on novelty×materiality. Legacy calls have no valence scores and are never silently rescored. Incomplete scoring/price coverage remains partial.",
      "Freshness is based on observation timestamps, not request time. Stale/invalid prices do not enter current mover ranks. Reads may use existing market-data adapters/caches but never run Jev, retry paid jobs, notify or trade."]};
}

import { MarketSpotlightQuerySchema, SEED_BEATS, type MarketSpotlightResponse } from "@rarebird/contracts";
import { NewsError } from "./news.js";
import { readStockAttention } from "./stock-attention-store.js";
import { aggregateStockAttention } from "./stock-attention.js";
import { readStockScreener } from "./stock-screener-store.js";
import { researchStockQuotes, type ResearchStockQuotes } from "./stock-research-quotes.js";
import { cryptoMarkets } from "./market.js";
import { UpstreamCache } from "./market-cache.js";
import { marketSpotlight, type MoveObservation } from "./market-spotlight.js";
const cache = new UpstreamCache();
const catalog = new Map(SEED_BEATS.map(a=>[a.beat_id,a]));
type Dependencies = { attention: typeof readStockAttention; crypto: typeof cryptoMarkets; stocks: typeof readStockScreener; quotes: typeof researchStockQuotes };
const defaults: Dependencies = {attention:readStockAttention,crypto:cryptoMarkets,stocks:readStockScreener,quotes:researchStockQuotes};
export async function readMarketSpotlight(raw: unknown, override?: Partial<Dependencies>, now = Date.now()): Promise<MarketSpotlightResponse> {
  const query = MarketSpotlightQuerySchema.safeParse(raw);
  if(!query.success) throw new NewsError("invalid_request","Use asset equity/crypto and limit 1–10.",400);
  const {asset,limit}=query.data, deps={...defaults,...override};
  const empty=aggregateStockAttention([],[],{feed_rows:0,feed_rows_ahead_of_cursor:0,worker_status:"unavailable",worker_last_success_at:null,pending_comparisons:0,failed_comparisons:0,truncated:false},now,50,asset,24);
  const newsTask=deps.attention({asset,limit:50,window_hours:24}).catch(()=>({...empty,status:"unavailable" as const}));
  const marketTask = (asset === "crypto" ? deps.crypto({noStale:true}) : deps.stocks({})).then(value=>({value}),()=>({value:null}));
  let observations: MoveObservation[]=[],unmatched=0,scope="Market data unavailable";
  const news = await newsTask;
  try {
    if(asset==="crypto") {
      const result=await marketTask; const data=result.value as Awaited<ReturnType<typeof cryptoMarkets>> | null; if(!data) throw new Error("market unavailable"); scope=`CoinGecko ${data.data.coverage}; ${data.data.assets.length} provider rows; exact name and symbol matches only`;
      for(const row of data.data.assets) {
        const matches=SEED_BEATS.filter(a=>a.asset==="crypto"&&a.ticker.toLowerCase()===row.symbol.toLowerCase()&&a.label.toLowerCase()===row.name.toLowerCase());
        if(matches.length!==1){unmatched++;continue;}
        if(row.price_usd===null||row.observed_at===null){unmatched++;continue;}
        const a=matches[0]!;
        observations.push({beat_id:a.beat_id,ticker:a.ticker,label:a.label,price_usd:row.price_usd,observed_at:row.observed_at,source:"CoinGecko",source_url:data.source_url,
          short_change_percent:row.change_1h===null?null:row.change_1h*100,context_change_percent:row.change_24h===null?null:row.change_24h*100,context_observed_at:row.observed_at});
      }
    } else {
      const result=await marketTask; const frame=result.value as Awaited<ReturnType<typeof readStockScreener>> | null; if(!frame) throw new Error("market unavailable");
      const measured=frame.coverage.filter(c=>c.metrics).sort((a,b)=>Math.abs(b.metrics!.asset_return_bps)-Math.abs(a.metrics!.asset_return_bps));
      const ids=[...new Set([...measured.slice(0,60).map(c=>c.beat_id),...news.ranking.slice(0,30).map(r=>r.beat_id),...SEED_BEATS.filter(a=>!a.asset&&["AAPL","NVDA","MSFT","GOOGL"].includes(a.ticker)).map(a=>a.beat_id)])].slice(0,100);
      const load=()=>deps.quotes(ids);
      const prices: ResearchStockQuotes=await (override?load():cache.read("spotlight-stock-context:"+ids.slice().sort().join(","),30000,load,{noStale:true}).then(c=>c.value)).catch(()=>({source:"alpaca" as const,feed:frame.source.feed,coverage:frame.source.coverage,fetched_at:new Date(now).toISOString(),quotes:{},prices:{}}));
      const map=new Map<string,MoveObservation>();
      for(const row of measured){const m=row.metrics!,a=catalog.get(row.beat_id);if(!a)continue;
        const candidate=prices.prices?.[row.beat_id];
        const context=candidate?.symbol===a.ticker?candidate:undefined;
        map.set(row.beat_id,{beat_id:row.beat_id,ticker:a.ticker,label:a.label,price_usd:m.price,price_kind:"midpoint",price_observed_at:m.quote_at,observed_at:m.measured_at,source:`Alpaca ${frame.source.feed}`,source_url:"https://alpaca.markets/data",short_change_percent:m.asset_return_bps/100,
          context_change_percent:context?.change_percent??null,context_observed_at:context?.observed_at??null});
      }
      for(const id of ids){const p=prices.prices?.[id],a=catalog.get(id);if(!p||!a||p.symbol!==a.ticker)continue;
        const old=map.get(id);if(old&&now-Date.parse(old.observed_at)<=90000)continue;
        map.set(id,{beat_id:id,ticker:a.ticker,label:a.label,price_usd:p.price,price_kind:p.kind,price_observed_at:p.observed_at,observed_at:p.observed_at,source:`Alpaca ${prices.feed}`,source_url:"https://alpaca.markets/data",short_change_percent:null,context_change_percent:p.change_percent,context_observed_at:p.observed_at});
      }
      observations=[...map.values()];scope=`Stored US-equity 5m measurements (${frame.coverage.length} coverage rows); prior-close context for ${ids.length} bounded measured/news/pilot candidates; ${prices.coverage}`;
    }
  } catch { /* Missing market coverage stays partial; stored news remains independently available. */ }
  return marketSpotlight(observations,news,scope,unmatched,override?now:Date.now(),limit);
}

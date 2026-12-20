import type { HyperliquidWorkspaceContract, HyperliquidWorkspaceSnapshot } from "@rarebird/api";
import { freshHeadline, isPriceRecap } from "./home-attention";
import { reactionMarkets, type ClosingBand } from "./closing-bands";
import { hyperliquidAt, hyperliquidWorkspaceHref } from "./market-workspace";
import type { OpeningCandidate, OpeningEvidence } from "./prediction-openings";
import { storyPairing, storyPriceWatch, type derivatives } from "./signal-desk";

type Position = ReturnType<typeof derivatives>["positions"][number];
type Tick = Position["values"][number];
type Pair = { at: number; markAt: number; yes: number; price: number };
type Quote = {
  id: string; venue: "Hyperliquid" | "Polymarket"; href: string; strike: number; ends: number;
  yes: number; bid: number; ask: number; at: number; points: number | null;
  history: Pair[]; first?: Tick; band?: ClosingBand;
};
type Article = { item: OpeningEvidence; phase: "earlier" | "inside" | "later"; since: null | {
  from: number; to: number; price: number; points: number;
} };
const minute = 60_000;
const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const delta = (a: number,b: number) => (b/a-1)*100;
export const money = (n: number) => "$"+n.toLocaleString("en-US",{maximumFractionDigits:4});
export const clock = (at: number) => new Date(at).toISOString().slice(11,16);
export const rounded = (n: number) => Number(n.toFixed(2));
export const signed = (n: number) => (rounded(n)>0?"+":"")+rounded(n).toFixed(2);
const cents = (n: number) => rounded(n)+"¢";
const pp = (n: number) => Math.abs(rounded(n))+" "+(Math.abs(rounded(n))===1?"point":"points");

// One contract and one perp. A mark from a different sampling cycle must
// never become a contemporaneous response to a change in the order book.
function hipQuote(c: HyperliquidWorkspaceContract,p: Position,now: number): Quote | null {
  const q = c.quote, at = Date.parse(c.book_observed_at), strike = Number(c.threshold);
  if (!q || c.side_label!=="Yes" || c.rule?.comparison!=="above" || c.rule.settlement_kind!=="mark" ||
      !c.rule.settlement_reference || c.beat_id!==p.id || c.ticker!==p.ticker || !(strike>0 && finite(strike)) ||
      Date.parse(c.observed_at)!==p.observed || !(at<=now && now-at<12*minute && Math.abs(at-p.observed)<=minute)) return null;
  const bid=q.best_bid_cents, ask=q.best_ask_cents, yes=q.midpoint_cents;
  if (![bid,ask,yes].every(finite) || bid<0 || ask>100 || ask<=bid || Math.abs((ask+bid)/2-yes)>.001) return null;
  const history: Pair[] = [];
  function add(book: number,markAt: number,value: number,mark?: number) {
    const tick=p.values.find(v=>v.at===markAt);
    if (!tick || (mark!==undefined && mark!==tick.price) || !finite(value) || value<0 || value>100 ||
        !(book<=at && at-book<=61*minute && Math.abs(markAt-book)<=minute)) return;
    if (history.some(h=>h.at===book || h.markAt===markAt)) return;
    history.push({at:book,markAt,yes:value,price:tick.price});
  }
  add(at,p.observed,yes);
  const move=c.signals?.odds_moved, mark=c.signals?.underlying_move;
  // Before the history field rolls out the previous synchronized pair is
  // also available from the two validated change records.
  if (move && mark?.aligned && Date.parse(move.to_observed_at)===at &&
      move.to_observed_at===mark.to_observed_at && move.from_observed_at===mark.from_observed_at &&
      Date.parse(mark.to_mark_observed_at)===p.observed && finite(move.to_midpoint_cents) &&
      Math.abs(move.to_midpoint_cents-yes)<.001 && Math.abs(yes-move.from_midpoint_cents-move.change_pp)<.001)
    add(Date.parse(move.from_observed_at),Date.parse(mark.from_mark_observed_at),move.from_midpoint_cents);
  if (Array.isArray(c.quote_history)) for (const point of c.quote_history.slice(-8)) {
    if (point && finite(point.mark_price)) add(Date.parse(point.observed_at),Date.parse(point.mark_observed_at),point.midpoint_cents,point.mark_price);
  }
  history.sort((a,b)=>a.at-b.at);
  const prev=history.at(-2);
  const first=prev && at-prev.at>=minute && p.observed-prev.markAt>=minute
    ? p.values.find(v=>v.at===prev.markAt) : undefined;
  return {id:c.id,venue:"Hyperliquid",href:hyperliquidWorkspaceHref(c),strike,ends:Date.parse(c.expiry),
    yes,bid,ask,at,history,first,points:first && prev ? yes-prev.yes : null};
}

function context(row: OpeningCandidate | undefined,quote: Quote|null,first: Tick,last: Tick,now: number): Article|null {
  if (!row || !(Date.parse(row.expiresAt??"")>now)) return null;
  const relevant=row.evidence.filter(e=>e.scores && e.scores.identity>=.90 && e.scores.relevance>=.65 &&
    e.scores.materiality>=.40 && Date.parse(e.published_at)<=now && now-Date.parse(e.published_at)<12*60*minute);
  // A fresh material development takes precedence over a recap. Never attach a
  // broad keyword match to the wrong coin, or turn the Jev rating into odds.
  const item=relevant.sort((a,b)=>{
    const priority=(e:OpeningEvidence)=>isPriceRecap(e.title) ? 0 :
      row.development?.report_id===e.report_id && row.development.phase!=="moving" ? 3 :
      freshHeadline(e.title,e.published_at,e.scores!,now) ? 2 : 1;
    return priority(b)-priority(a) || Date.parse(b.published_at)-Date.parse(a.published_at);
  })[0];
  if (!item) return null;
  const publication=Date.parse(item.published_at);
  const start=Math.min(first.at,quote?.first ? quote.history.at(-2)!.at : first.at);
  const end=Math.max(last.at,quote?.at??0);
  const phase=publication<=start?"earlier":publication>end?"later":"inside";
  // A post-publication comparison starts with the first saved pair wholly
  // after publication, not a fabricated quote at the time of the headline.
  const from=quote?.history.find(v=>Math.min(v.at,v.markAt)>=publication);
  const to=quote?.history.at(-1);
  const since=from && to && to.at-from.at>=minute && Math.max(from.at,from.markAt)-publication<=12*minute
    ? {from:from.at,to:to.at,price:delta(from.price,to.price),points:to.yes-from.yes} : null;
  return {item,phase,since};
}

function describe(ticker: string, price: number, oi: number, quote: Quote|null, minutes: number, hour: Position) {
  const points=quote?.points;
  const up=price>0, direction=up?"up":"down";
  const move=rounded(price)===0?"is flat":up?"rises":"falls";
  const material=Math.abs(rounded(price))>=.05;
  const short=hour.minutes>=minutes+10 && material && Math.abs(hour.price)>=.05 && price*hour.price<0;
  const interest=rounded(oi)===0?"is flat":oi>0?"is rising":"is falling";
  const hourRead = short ? ` ${ticker} is still ${signed(hour.price)}% over ${hour.minutes} min.` : "";
  if (quote && points!=null) {
    const spread=quote.ask-quote.bid;
    const odds=rounded(points)===0?"is flat":`${points>0?"gains":"loses"} ${pp(points)}`;
    const previous=quote.first && quote.history.at(-2);
    const inside=previous && previous.yes>=quote.bid && previous.yes<=quote.ask;
    const prior=previous && cents(previous.yes);
    const book=inside ? `The earlier ${prior} midpoint is still inside the ${cents(quote.bid)}–${cents(quote.ask)} spread.` :
      previous ? points>0 ? `Buyers now bid ${cents(quote.bid)}, above the previous ${prior} midpoint.` :
        `Sellers now ask ${cents(quote.ask)}, below the previous ${prior} midpoint.` :
        `Yes ${odds} over the past hour. The spread is ${cents(spread)}.`;
    if (spread>3 || Math.abs(points)<=spread) return {
      kind:"spread", tag:"Spread check",
      title:inside ? `${ticker} odds ${rounded(points)===0?"hold":"shift"} inside the spread` :
        `${ticker} odds ${points>0?"rise":points<0?"fall":"hold"} on a ${cents(spread)} spread`, read:book};
    if (material && price*points<0) return {kind:"split",tag:"Divergence",title:`${ticker} ${move}, but Yes ${odds}`,read:book};
    if (short) return {kind:"turn",tag:"Reversal",title:`${ticker} ${up?"rebounds":"pulls back"} as Yes ${odds}`,read:book+hourRead};
    if (!material) return {kind:"odds",tag:"Odds moving",title:`Yes ${odds} while ${ticker} barely moves`,read:book};
    return {kind:"together",tag:"Moving together",title:`${ticker} ${move} and Yes ${odds}`,read:book};
  }
  if (!material && Math.abs(oi)>=.25) return {kind:"position",tag:"Positioning",
    title:`${ticker} holds steady as positions ${oi>0?"build":"unwind"}`,
    read:`Open interest changed ${signed(oi)}% while the perp moved only ${signed(price)}% in ${minutes} min.`};
  if (material && price*oi<0 && Math.abs(oi)>=.05) return {kind:"position",tag:"Positioning",
    title:`${ticker} moves ${direction} as open interest ${oi>0?"builds":"falls"}`,
    read:`Open interest changed ${signed(oi)}% in ${minutes} min. ${up?"The rally came with fewer contracts open.":"Exposure grew into the decline."}`};
  return {kind:"watch",tag:quote?"Strike watch":"Perp activity",title:`${ticker} ${move}${rounded(price)===0?"":" "+Math.abs(rounded(price))+"%"} in ${minutes} min`,
    read:quote?.venue==="Polymarket" ? `Yes is ${cents(quote.yes)}. There isn’t a full hour of perp prices to compare with the hourly odds change.` :
      quote ? `The current Yes spread is ${cents(quote.ask-quote.bid)}. A second paired quote is needed to compare moves.` : `Open interest ${interest} (${signed(oi)}%).`};
}

function reaction(p: Position, quote: Quote|null, asset: OpeningCandidate|undefined, now:number, watchTarget=asset) {
  const first=quote?.first??p.values[0]!, last=p.values.at(-1)!;
  const minutes=Math.round((last.at-first.at)/minute), price=delta(first.price,last.price), oi=delta(first.contracts,last.contracts);
  const news=context(asset,quote,first,last,now);
  const label=describe(p.ticker,price,oi,quote,minutes,p);
  const recent=news?.item.scores && freshHeadline(news.item.title,news.item.published_at,news.item.scores,now)
    && asset?.development?.phase!=="moving";
  if (quote?.band) {
    const {lower,upper,implied}=quote.band;
    const distance=delta(last.price,quote.strike);
    label.kind="range";
    label.tag="Closing range";
    label.title=rounded(distance)===0 ? `${p.ticker} is at the ${money(quote.strike)} line` :
      `${p.ticker} is ${Math.abs(rounded(distance))}% from ${money(quote.strike)}`;
    label.read=`Polymarket prices a ${money(lower)}–${money(upper)} finish at ${cents(implied*100)}. Distance uses the perp. Binance sets the close.`;
  }
  if (news?.since && quote && !isPriceRecap(news.item.title)) {
    const {price:change,points,from,to}=news.since;
    const spread=quote.ask-quote.bid;
    const opposite=Math.abs(change)>=.05 && Math.abs(points)>spread && change*points<0;
    label.kind=opposite?"split":Math.abs(points)<=spread?"spread":"move";
    label.tag="After publication";
    label.title=opposite ? `${p.ticker} and Yes moved in opposite directions` :
      Math.abs(points)<=spread ? `${p.ticker} odds are within one spread of the first quote` :
        `${p.ticker} Yes ${points>0?"gained":"lost"} ${pp(points)} after the report`;
    label.read=`From ${clock(from)} to ${clock(to)} UTC, the perp moved ${signed(change)}% and Yes moved ${signed(points)} pp. The spread is ${cents(spread)}.`;
  } else if (news && recent && news.phase!=="earlier") {
    label.kind="watch";
    label.tag="New report";
    label.title=news.item.title;
    label.read=news.phase==="later"
      ? "The latest market sample predates the report. The next update will give us a first reading."
      : "This window starts before publication. It’s too early to attribute the full move to this report.";
  }
  const spread=quote ? quote.ask-quote.bid : 0;
  // Ranking is only a display order. A thin or extreme quote should not
  // outrank a paired liquid move on headline volume or nominal delta alone.
  const paired=quote?.points!=null;
  const usable=paired && spread<=3 && Math.abs(quote!.points!)>spread;
  const priority=(recent?70:news && !isPriceRecap(news.item.title)?8:0)+(paired?30:quote?.band?24:quote?12:0)+(usable?18:0)+(news?.since?32:0)+
    (label.kind==="split" || label.kind==="turn"?8:0)+(quote && quote.yes>4 && quote.yes<96?7:0)+
    Math.min(5,Math.abs(price)+Math.abs(oi))+(news?Math.max(0,5-(now-Date.parse(news.item.published_at))/36/minute):0);
  const watch=quote ? (quote.venue==="Hyperliquid" ?
    last.price===quote.strike ? "The mark is at the strike. Yes requires a finish above it." :
    `A ${money(Math.abs(last.price-quote.strike))} ${last.price>quote.strike?"drop":"rise"} would put ${p.ticker} at the strike. The mark at expiry decides it.` :
    `Watch the Binance close against ${money(quote.strike)} at ${clock(quote.ends)} UTC. The perp is only a reference.`)
    : `Compare the next mark with ${money(first.price)}, where this window started.`;
  return {...label,priority,watch,key:quote ? quote.venue+"-"+quote.id : p.ticker,ticker:p.ticker,
    perp:p,price,oi,first,last,minutes,quote,news,asset,watchTarget,spread};
}
export type Reaction = ReturnType<typeof reaction>;

export function marketReactions(positions: Position[],snapshot: HyperliquidWorkspaceSnapshot|null|undefined,
  body: unknown, rows:OpeningCandidate[], now:number) {
  const markets=reactionMarkets(body,now);
  const contracts=hyperliquidAt(snapshot??null,now)?.contracts??[];
  const result:Reaction[]=[];
  for(const p of positions) {
    const asset=rows.find(r=>r.kind==="crypto" && r.subject===p.ticker && r.id==="asset:"+p.id && Date.parse(r.expiresAt??"")>now);
    const quotes=contracts.map(c=>hipQuote(c,p,now)).filter(q=>q!==null);
    // Gamma changes are rolling, never event-time observations. Only compare
    // hours with similar endpoints, and show both timestamps in the details.
    const options=markets.hourly.filter(m=>m.ticker===p.ticker && Math.abs(Date.parse(m.observedAt)-p.observed)<=5*minute)
      .sort((a,b)=>Math.abs(a.yes-50)-Math.abs(b.yes-50));
    const pm=options[0];
    const mark=p.values.at(-1)!.price;
    const range=markets.ranges.find(({band,low,high})=>band.ticker===p.ticker && band.lower<=mark && mark<=band.upper &&
      [low,high].every(leg=>Math.abs(Date.parse(leg.observedAt)-p.observed)<=5*minute) &&
      Math.abs(Date.parse(low.observedAt)-Date.parse(high.observedAt))<=minute);
    // Keep an hourly move only when both clocks support a rolling hour.
    // Otherwise use a contemporaneous range, anchored to its nearer leg.
    if (range && (!pm || Math.abs(p.minutes-60)>2 || pm.endsAt!==range.band.endsAt || pm.yes<=4 || pm.yes>=96)) {
      const {band,low,high}=range;
      const nearerLower=mark-band.lower<=band.upper-mark;
      const leg=nearerLower?low:high;
      quotes.push({id:leg.id,venue:"Polymarket",href:nearerLower?band.lowerHref:band.upperHref,
        strike:nearerLower?band.lower:band.upper,ends:Date.parse(band.endsAt),yes:100*leg.yes,bid:100*leg.bid,ask:100*leg.ask,
        at:Date.parse(leg.observedAt),history:[],points:null,band});
    } else if(pm) quotes.push({id:pm.id,venue:"Polymarket",href:pm.href,strike:pm.strike,ends:Date.parse(pm.endsAt),yes:pm.yes,bid:pm.bid,ask:pm.ask,
      at:Date.parse(pm.observedAt),history:[],points:Math.abs(p.minutes-60)<=2 ? pm.changePp : null});
    if (quotes.length) for(const quote of quotes) {
      const id=quote.venue.toLowerCase()+":"+quote.id;
      const contract=rows.find(row=>row.id===id && Date.parse(row.expiresAt??"")>now);
      result.push(reaction(p,quote,asset,now,contract));
    }
    else if (asset || p.divergent || Math.abs(p.interest)>=.25) result.push(reaction(p,null,asset,now));
  }
  return result.sort((a,b)=>b.priority-a.priority || a.key.localeCompare(b.key));
}

export type NewsLead = {
  key: string; tag: string; ticker: string; report: OpeningEvidence;
  watchTarget: OpeningCandidate; next: string;
  pairing?: ReturnType<typeof storyPairing>;
  priceWatch?: ReturnType<typeof storyPriceWatch>;
};

// A first-hand quote is optional for news discovery. Only display a saved,
// active development for the same asset and report, never a keyword hit.
export function pulseEntries(reactions: Reaction[], stories: OpeningCandidate[], now: number): (Reaction | NewsLead)[] {
  const featured: (Reaction | NewsLead)[] = [];
  const storyIds = new Set<string>();
  const paired = new Set<Reaction>();
  for (const asset of stories) {
    const d = asset.development;
    if (asset.kind !== "crypto" || !d || d.phase==="moving" || storyIds.has(d.report_id) ||
        !(Date.parse(d.valid_until)>now && Date.parse(asset.expiresAt??"")>now)) continue;
    const report=asset.evidence.find(e=>e.report_id===d.report_id && e.published_at===d.published_at);
    if (!report?.scores || !(report.scores.identity>=.9 && report.scores.relevance>=.65)
      || !freshHeadline(report.title,report.published_at,report.scores,now)) continue;
    // The worker verifies the asset and report, not any particular strike
    // on this screen. Keep that observation on its own news card.
    const pairing=storyPairing(asset,now);
    const priceWatch=storyPriceWatch(asset,now);
    const linked=!pairing && !priceWatch && reactions.find(r=>r.asset?.id===asset.id && r.news?.item.report_id===report.report_id);
    if (linked) {
      featured.push(linked);
      paired.add(linked);
    } else {
      featured.push({key:"news-"+report.report_id,tag:pairing?"Price + odds":priceWatch?"Price watch":d.phase==="follow_up"?"Follow-up":"Developing",
        ticker:asset.subject,report,watchTarget:asset,next:d.next_check,pairing,priceWatch});
    }
    storyIds.add(d.report_id);
    if (featured.length===3) break;
  }
  return [...featured,...reactions.filter(r=>!paired.has(r))];
}

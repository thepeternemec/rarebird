import { useEffect, useRef, type ReactNode } from "react";
import { ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight, Radio, Sparkles, Star, X } from "lucide-react";
import { isDeveloping, storyPairing, storyPriceWatch } from "@/lib/signal-desk";
import type { OpeningCandidate, OpeningEvidence } from "@/lib/prediction-openings";
import AssetMark from "./asset-mark";
import ShareDiscovery from "./share-discovery";

export function socialSource(report?: OpeningEvidence) {
  return report && /^(X @\w+) · Unverified post$/.exec(report.source)?.[1];
}

const clock = (at: string) => new Date(at).toISOString().slice(11, 16) + " UTC";
function Byline({ row }: { row: OpeningCandidate }) {
  const report = row.kind === "stock" || row.kind === "crypto" ? row.evidence[0] : null;
  const account = report && socialSource(report);
  const at = report?.published_at ?? row.observedAt;
  const url = report?.url ?? row.assessment?.url;
  return <div className="of-report">
    {account && <span className="attention-unverified">Unverified post</span>}
    {url && <a href={url} target="_blank" rel="noopener noreferrer">
      <span>{account ? "Check original · " + account : report?.source ?? row.assessment?.source}</span>
      <ArrowUpRight size={13} aria-hidden="true"/>
    </a>}
    {at && <time dateTime={at}>{!report && "Observed "}{clock(at)}</time>}
  </div>;
}

const coins: Record<string,string> = { BTC:"bitcoin",ETH:"ethereum",SOL:"solana",HYPE:"hyperliquid",USDT:"tether",USDC:"usd-coin",BNB:"binancecoin", XRP:"ripple" };

function Identity({ row, now, spotlight }: { row: OpeningCandidate; now: number; spotlight?: boolean }) {
  const venue = row.kind === "polymarket" || row.kind === "hyperliquid";
  const watch = storyPriceWatch(row, now);
  const label = venue ? row.subject : storyPairing(row, now) ? "Early signal" : watch ? "Price watch"
    : isDeveloping(row) ? row.development?.phase === "follow_up" ? "Follow-up" : "Developing"
    : row.change != null ? row.evidence.length ? "News + move" : "Market move"
    : row.development?.phase === "moving" ? "Move observed" : "News discovery";
  return <div className="signal-identity">
    {venue ? <span className="signal-quote">{row.marketValue}</span> :
      <AssetMark ticker={row.subject} coinId={row.kind === "crypto" ? coins[row.subject] || "other" : undefined}/>}
    <div><strong>{venue ? row.categoryLabel : row.subject}</strong>
      <span>{venue ? row.marketCaption : row.subjectName !== row.subject ? row.subjectName : row.categoryLabel}</span>
    </div>
    <small data-early={isDeveloping(row) || undefined}>{label}</small>
    {spotlight && watch && <small>{watch.range} range</small>}
    {spotlight && row.change && !watch && !row.development?.pairing && <small>{row.change} in {row.marketCaption.split(" · ")[0]}</small>}
  </div>;
}

function Insight({ row, now }: { row: OpeningCandidate; now: number }) {
  const pairing = storyPairing(row, now), watch = storyPriceWatch(row, now);
  if (pairing) return <span>Price &amp; odds <b>Quiet</b></span>;
  if (watch) return <span>{watch.label} <b>{watch.range}</b></span>;
  if (row.change && (row.kind === "stock" || row.kind === "crypto")) return <span>
    {row.marketCaption.split(" · ")[0]} <b data-direction={row.changeDirection}>{row.change}</b></span>;
  if (row.assessment) return <span>Attention <b>{row.assessment.score.toFixed(1)}/100</b></span>;
  if (row.evidence[0]?.scores) return <span>Relevance <b>{Math.round(row.evidence[0].scores.relevance * 100)}/100</b></span>;
  return <span>{row.categoryLabel} <b>{row.marketValue}</b></span>;
}

type Actions = {
  row: OpeningCandidate; now: number; saved: boolean;
  onSave: () => void; onBrief: () => void; busy: boolean;
};

function Save({ row, saved, onSave }: Actions) {
  return <button type="button" className="signal-star" aria-label={`Watch ${row.subject} signal`}
    aria-pressed={saved} onClick={onSave}>
    <Star size={18} fill={saved ? "currentColor" : "none"} aria-hidden="true" />
  </button>;
}
function Brief({ row, onBrief, busy }: Actions) {
  return <button type="button" className="signal-brief" disabled={busy}
    aria-label={`Open prediction for ${row.subject}: ${row.title}`} onClick={onBrief}>
    <Sparkles size={15} aria-hidden="true"/>AI brief
  </button>;
}

export type Slide = { index: number; count: number; change: (index: number) => void };
function SlideControls({ index, count, change }: Slide) {
  return <div className="signal-slide-controls">
    <button type="button" aria-label="Previous signal" onClick={()=>change(index - 1)}><ChevronLeft size={18}/></button>
    <span aria-live="polite" aria-atomic="true">{index + 1} / {count}</span>
    <button type="button" aria-label="Next signal" onClick={()=>change(index + 1)}><ChevronRight size={18}/></button>
  </div>;
}

export function SignalCard({ slide, onInspect, fresh, ...props }: Actions & {
  slide?: Slide; fresh: boolean; onInspect: () => void;
}) {
  const { row, now } = props;
  const start = useRef<{x:number; y:number} | null>(null);
  return <article className={slide ? "of-card signal-cover" : "of-card signal-tile"} data-kind={row.kind}
    data-phase={row.development?.phase} data-slide={slide?.index}
    onTouchStart={e=>{
      const point = e.touches[0];
      start.current = point && e.touches.length === 1 && !(e.target as Element).closest("dialog") ? {x:point.clientX,y:point.clientY} : null;
    }}
    onTouchEnd={e=>{
      const from = start.current, point = e.changedTouches[0];
      start.current = null;
      if (!slide || !from || !point || slide.count < 2) return;
      const dx = point.clientX - from.x;
      if (Math.abs(dx) > Math.max(50, Math.abs(point.clientY-from.y)*1.6)) slide.change(slide.index + (dx<0 ? 1 : -1));
    }}>
    <header className="signal-top">
      {slide ? <span className="signal-kicker"><Radio size={19} aria-hidden="true" />Signal spotlight</span> : <Identity row={row} now={now}/>}
      <ShareDiscovery signal={row} compact />
      <Save {...props}/>
    </header>
    <div className="signal-copy" aria-live={slide ? "polite" : undefined}>
      {slide && <Identity row={row} now={now} spotlight/>}
      {fresh && <span className="signal-new">New since last visit</span>}
      <h3 data-long={row.title.length>95 || undefined}>
        <button type="button" onClick={onInspect} aria-haspopup="dialog">{row.title}</button>
      </h3>
      <Byline row={row}/>
    </div>
    <footer className="signal-actions">
      {slide ? <button className="signal-inspect" type="button" onClick={onInspect} aria-haspopup="dialog">
        View signal <ArrowRight size={16} aria-hidden="true" />
      </button> : <Insight row={row} now={now}/>}
      <Brief {...props}/>
      {slide && slide.count > 1 && <SlideControls {...slide}/>}
    </footer>
  </article>;
}

export function SignalSheet({ children, dismiss, ...props }: Actions & { children: ReactNode; dismiss: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const el = dialog.current!;
    const previous = document.body.style.overflow;
    el.showModal();
    document.body.style.overflow = "hidden";
    return ()=>{ el.close(); document.body.style.overflow = previous; };
  },[]);
  const {row, now} = props;
  return <dialog className="signal-sheet" ref={dialog} aria-labelledby="inspected-title"
    onCancel={dismiss} onClick={e=>{ if(e.target === e.currentTarget) dismiss(); }}>
    <div>
      <header className="signal-top">
        <Identity row={row} now={now}/>
        <ShareDiscovery signal={row} compact />
        <Save {...props}/>
        <button type="button" className="signal-close" onClick={dismiss} aria-label="Close signal"><X size={20}/></button>
      </header>
      <h2 id="inspected-title">{row.title}</h2>
      <Byline row={row}/>
      {children}
      <footer className="signal-actions">
        <a href={row.href}>{row.kind === "stock" || row.kind === "crypto" ? `View ${row.subject}` : "View market"}<ArrowUpRight size={16}/></a>
        <Brief {...props}/>
      </footer>
    </div>
  </dialog>;
}

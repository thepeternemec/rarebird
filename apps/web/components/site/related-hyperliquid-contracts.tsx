"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { HyperliquidWorkspaceSnapshot } from "@rarebird/api";
import { hyperliquidWorkspaceHref, hyperliquidAt } from "@/lib/market-workspace";
import PerpStrip from "./perp-strip";
import "./related-hyperliquid-contracts.css";

/** One local deadline for perp prices and contract links, including background tabs. */
export function useSavedContracts(initial?: HyperliquidWorkspaceSnapshot | null, serverNow = 0) {
  const [clock, setClock] = useState(serverNow);
  const now = Math.max(serverNow, clock);
  useEffect(() => {
    const current = hyperliquidAt(initial ?? null, now);
    if (!current) return;
    const next = Math.min(Date.parse(current.valid_until), ...current.contracts.flatMap(row => [Date.parse(row.expiry), Date.parse(row.valid_until)]));
    if (!Number.isFinite(next)) return;
    const expire = () => setClock(Date.now());
    const check = () => { if (!document.hidden && Date.now() >= next) expire(); };
    const timer = window.setTimeout(expire, Math.max(0, next - Date.now() + 1));
    document.addEventListener("visibilitychange", check);
    return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange", check); };
  }, [initial, now]);
  return hyperliquidAt(initial ?? null, now);
}

export function CryptoPerps({ snapshot }: { snapshot: HyperliquidWorkspaceSnapshot }) {
  return <section className="crypto-perps">
    <header>Hyperliquid perps <span>Mark prices · {new Date(snapshot.generated_at).toISOString().slice(11, 16)} UTC</span></header>
    <PerpStrip rows={snapshot.perps}/>
  </section>;
}

export default function RelatedHyperliquidContracts({ beatId, snapshot }: {
  beatId: string; snapshot: HyperliquidWorkspaceSnapshot;
}) {
  const contracts = snapshot.contracts.filter(row => row.beat_id === beatId);
  if (!contracts.length) return null;
  return <nav className="hl-related-contracts" aria-label={`Related Hyperliquid contracts for ${contracts[0]!.ticker}`}>
    <div><span>Hyperliquid · {contracts[0]!.ticker} contracts</span></div>
    <ul>{contracts.map(contract => <li key={contract.id}>
      <Link prefetch={false} href={hyperliquidWorkspaceHref(contract)}>
        <span>{contract.question}</span>
        <small>{contract.side_label} · {contract.quote
          ? `${contract.quote.midpoint_cents}¢ midpoint · ${contract.quote.spread_cents}¢ spread`
          : "Book unavailable"} · Expires {new Date(contract.expiry).toLocaleString("en-US", {
            timeZone: "UTC", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
          })} UTC</small>
        <b>Inspect depth <ArrowUpRight size={13} aria-hidden="true" /></b>
      </Link>
    </li>)}</ul>
  </nav>;
}

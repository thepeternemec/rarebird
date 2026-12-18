"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { HyperliquidWorkspaceSnapshot } from "@rarebird/api";
import { hyperliquidWorkspaceHref } from "@/lib/market-workspace";
import { hyperliquidAt } from "@/lib/market-workspace";
import "./related-hyperliquid-contracts.css";

/** Server-supplied, already bounded snapshot; the client only hides expired links. */
export default function RelatedHyperliquidContracts({ beatId, initial, now: serverNow }: {
  beatId?: string; initial: HyperliquidWorkspaceSnapshot | null; now: number;
}) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const current = hyperliquidAt(initial, now);
    if (!current) return;
    const next = Math.min(...current.contracts.flatMap(row => [Date.parse(row.expiry), Date.parse(row.valid_until)]).filter(at => at > now));
    if (!Number.isFinite(next)) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, next - Date.now() + 1));
    return () => window.clearTimeout(timer);
  }, [initial, now]);
  if (!beatId) return null;
  const current = hyperliquidAt(initial, now);
  const contracts = (current?.contracts ?? []).filter(row => row.beat_id === beatId);
  if (!contracts.length) return null;
  return <nav className="hl-related-contracts" aria-label={`Related Hyperliquid contracts for ${contracts[0]!.ticker}`}>
    <div><span>Hyperliquid · HIP-4 contracts</span><small>Matched by exact {contracts[0]!.ticker} asset ID · {contracts[0]!.side_label} side · snapshots expire</small></div>
    <ul>{contracts.map(contract => <li key={contract.id}><Link href={hyperliquidWorkspaceHref(contract)}>{contract.question}<small>{contract.side_label} · threshold ${contract.threshold} · {contract.venue_name ?? "Hyperliquid"} <ArrowUpRight size={11} aria-hidden="true" /></small></Link></li>)}</ul>
  </nav>;
}

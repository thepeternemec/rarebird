import { ArrowUpRight } from "lucide-react";
import type { HyperliquidWorkspaceSnapshot } from "@rarebird/api";
import CryptoMark from "./crypto-mark";
import "./perp-strip.css";

export default function PerpStrip({ rows, selected }: {
  rows: HyperliquidWorkspaceSnapshot["perps"]; selected?: string;
}) {
  if (!rows.length) return null;
  return <nav className="perp-strip desk-perps" aria-label="Hyperliquid perpetual futures">
    {rows.map(row => <a key={row.beat_id} href={`/app/markets?q=${encodeURIComponent(row.ticker)}`}
      data-selected={selected?.toUpperCase() === row.ticker}
      aria-label={`Search ${row.ticker} contracts across venues`}>
      <CryptoMark ticker={row.ticker}/>
      <div><b>{row.ticker} perp</b>
        <span>{row.mark_price.toLocaleString("en-US", { style: "currency", currency: "USD", maximumSignificantDigits: 7 })}</span>
      </div>
      <div><small>Hourly funding</small>
        <span>{Number.isFinite(row.funding_rate) ? (row.funding_rate * 100).toFixed(4) + "%" : "—"}</span>
      </div>
      <ArrowUpRight size={15} aria-hidden="true"/>
    </a>)}
  </nav>;
}

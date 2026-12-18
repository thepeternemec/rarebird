import { Compass } from "lucide-react";
import type { InvestorGuidance } from "@/lib/investor-guidance";
import "./prediction-engine.css";

const kindLabel = { stock: "Stocks", crypto: "Crypto", hyperliquid: "Hyperliquid", polymarket: "Prediction markets" } as const;

/** One consistent, plain-language read across all four market surfaces. */
export default function PredictionEngineCard({ guidance, loading = false, failed = false, subject, topSignal }: {
  guidance: InvestorGuidance | null; loading?: boolean; failed?: boolean; subject?: string;
  topSignal?: { href: string; label: string } | null;
}) {
  if (!guidance) return <section className="pe-card pe-fallback" aria-label="Prediction engine">
    <header className="pe-head">
      <span className="pe-kicker"><Compass size={15} aria-hidden="true" />Prediction engine</span>
      <span className="pe-quality"><small>Evidence quality</small><strong>{loading ? "Loading" : failed ? "Unavailable" : "Insufficient"}</strong></span>
    </header>
    <h2>{loading ? `Building a read for ${subject ?? "this asset"}…` : failed ? "The prediction engine is temporarily unavailable" : `No current read for ${subject ?? "this asset"}`}</h2>
    <p className="pe-fallback-copy">{loading ? "Saved evidence is loading. The prices and source links below remain independent."
      : failed ? "The saved feed could not be read. No replacement view or invented signal is shown."
        : "No current saved assessment meets the evidence gates for this asset. That does not mean nothing is happening; check the raw market details below or wait for fresh evidence."}</p>
    {!loading && !failed && topSignal && <a className="pe-top-signal" href={topSignal.href}>{topSignal.label}</a>}
    <p className="pe-disclaimer">Research guidance only · not investment advice or a probability forecast.</p>
  </section>;
  return <section className="pe-card" data-tone={guidance.tone} data-quality={guidance.quality} aria-label={`Prediction engine: ${guidance.subject}`}>
    <header className="pe-head">
      <span className="pe-kicker"><Compass size={15} aria-hidden="true" />Prediction engine <span>· {kindLabel[guidance.kind]}</span></span>
      <span className="pe-quality"><small>Evidence quality</small><strong>{guidance.qualityLabel}</strong></span>
    </header>
    <div className="pe-body">
      <div className="pe-verdict-line"><span className="pe-subject">{guidance.subject}</span><span className="pe-verdict">{guidance.verdict}</span></div>
      <h2>{guidance.headline}</h2>
      <p>{guidance.why}</p>
    </div>
    <div className="pe-guidance">
      <p><span>Next check</span>{guidance.nextCheck}</p>
      <p><span>Risk to this read</span>{guidance.risk}</p>
    </div>
    <footer className="pe-foot">
      <div className="pe-evidence-line"><span>{guidance.evidenceNote}</span>
        <details><summary>How this read is built</summary><p>{guidance.method}</p></details>
      </div>
      <p className="pe-disclaimer">Research guidance only · Not investment advice, a calibrated probability or a price forecast.</p>
    </footer>
  </section>;
}

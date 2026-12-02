import { ArrowDown, ArrowRight, Fingerprint, GitBranch, Layers3, Newspaper } from "lucide-react";
import "./event-flow-preview.css";

/** A labeled architecture illustration, never synthetic signals or invented scores. */
export default function MarketIntelligencePreview() {
  return <section className="ef-preview rb-home-width" aria-labelledby="market-preview-title">
    <header><span className="rb-home-label">The platform we’re building</span><h2 id="market-preview-title">See what’s emerging.<br />Know what supports it.</h2><p>Market data, news and models should work together—not leave an agent to join the dots. We’re building a screening engine that turns those inputs into structured, evidence-backed signals.</p><a href="/docs/connect">Explore the API <ArrowRight size={16} aria-hidden="true" /></a></header>
    <div className="ef-preview-map" aria-label="Illustrative market intelligence architecture, not live data"><div className="ef-preview-caption"><span>From evidence to agents</span><small>Target architecture · Not live data</small></div>
      <div className="ef-preview-inputs"><div><Newspaper size={19} aria-hidden="true" /><span>News + sources<small>Publisher · Link · Time</small></span></div><div><Layers3 size={19} aria-hidden="true" /><span>Market data<small>Price · Context · Coverage</small></span></div></div>
      <div className="ef-preview-connector" aria-hidden="true"><span /><ArrowDown size={18} /></div>
      <div className="ef-preview-model"><Fingerprint size={27} strokeWidth={1.3} aria-hidden="true" /><div><span>Type-safe AI</span><strong>Defined schemas. Validated outputs.</strong><p>Screening logic · Model judgments · Traceable evidence</p></div></div>
      <div className="ef-preview-connector" aria-hidden="true"><span /><ArrowDown size={18} /></div>
      <div className="ef-preview-event"><div><GitBranch size={18} aria-hidden="true" /><span>Agent-ready signals through MCP + API</span></div><ul><li><span>01</span>A defined structure and supporting data</li><li><span>02</span>Explicit confidence and uncertainty</li><li><span>03</span>Expiration and conditions to recheck</li></ul><p>Target signal design. Current endpoints differ.<br />Predictive cross-asset screening is in development.</p></div>
    </div>
  </section>;
}

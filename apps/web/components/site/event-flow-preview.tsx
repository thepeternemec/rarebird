import { ArrowDown, ArrowRight, Fingerprint, GitBranch, Layers3, Newspaper } from "lucide-react";
import "./event-flow-preview.css";

/** A labeled process map, never synthetic market events or invented scores. */
export default function EventFlowPreview() {
  return <section className="ef-preview rb-home-width" aria-labelledby="event-preview-title">
    <header><span className="rb-home-label">From many reports to a clearer picture</span><h2 id="event-preview-title">A flow of evidence.<br />Not another feed of noise.</h2><p>Follow a development across stock and crypto topics. Open the group to see what connects the reports—and what the model still cannot tell you.</p><a href="/app">Explore Events <ArrowRight size={16} aria-hidden="true" /></a></header>
    <div className="ef-preview-map" aria-label="Illustrative event flow, not live data"><div className="ef-preview-caption"><span>Reading the flow</span><small>Process illustration · Not live data</small></div>
      <div className="ef-preview-inputs"><div><Newspaper size={19} aria-hidden="true" /><span>Original reporting<small>Publisher · Link · Time</small></span></div><div><Layers3 size={19} aria-hidden="true" /><span>Market topics<small>Exact catalog identities</small></span></div></div>
      <div className="ef-preview-connector" aria-hidden="true"><span /><ArrowDown size={18} /></div>
      <div className="ef-preview-model"><Fingerprint size={27} strokeWidth={1.3} aria-hidden="true" /><div><span>TypeSafe AI</span><strong>Relationships, expressed as probabilities.</strong><p>Asset identity · Relevance · Same event · Duplicate</p></div></div>
      <div className="ef-preview-connector" aria-hidden="true"><span /><ArrowDown size={18} /></div>
      <div className="ef-preview-event"><div><GitBranch size={18} aria-hidden="true" /><span>One event candidate. Every source retained.</span></div><ul><li><span>01</span>Trace the original reports</li><li><span>02</span>Inspect each mapping and report pair</li><li><span>03</span>Check model, scored time and coverage</li></ul><p>Related reports are not necessarily duplicates.<br />Model agreement is not factual verification.</p></div>
    </div>
  </section>;
}

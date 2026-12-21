import { ChartNoAxesCombined, Cpu, Newspaper, ShieldCheck } from "lucide-react";
import "./feature-strip.css";

export type FeatureStripItem = { title: string; detail: string };
const DEFAULT_ITEMS: FeatureStripItem[] = [
  { title: "Collect reports", detail: "Sources and timestamps" },
  { title: "Check the story", detail: "Relevance and novelty" },
  { title: "Match the market", detail: "Question and settlement rules" },
  { title: "Check the reaction", detail: "Price and odds changes" },
];
const ICONS = [Newspaper, ShieldCheck, Cpu, ChartNoAxesCombined];

/** The landing page's four-step feature strip, reused on every public page and in the app. */
export default function FeatureStrip({ items = DEFAULT_ITEMS, intro = "How Rarebird checks a signal", className = "" }: { items?: FeatureStripItem[]; intro?: string | null; className?: string }) {
  return <section className={`rb-feature-strip ${className}`.trim()} aria-label="How Rarebird works">
    {intro && <p className="rb-feature-strip-intro">{intro}</p>}
    <ol className="rb-feature-strip-grid">
      {items.slice(0, 4).map((item, index) => {
        const Icon = ICONS[index % ICONS.length]!;
        return <li key={item.title} data-reveal="up" data-reveal-delay={index}><Icon size={25} strokeWidth={1.5} aria-hidden="true" /><span>{item.title}<small>{item.detail}</small></span></li>;
      })}
    </ol>
  </section>;
}

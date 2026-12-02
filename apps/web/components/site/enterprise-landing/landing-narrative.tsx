"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, Clock3, FileQuestion, Newspaper, ShieldCheck } from "lucide-react";

const STORIES = [
  {
    id: "evidence", label: "Market evidence", title: <>Start with the markets.<br />Keep the sources.</>,
    description: "Give agents market observations and stock and crypto reporting with exact asset identities, source links and timestamps. The news catalog spans 2,116 topics; market-data coverage varies by provider and asset. Freshness and gaps stay visible.",
    href: "/docs/data", action: "Explore the evidence",
  },
  {
    id: "question", label: "Type-safe AI", title: <>Defined inputs.<br />Inspectable judgments.</>,
    description: "Instead of treating free-form LLM prose as an interface, Rarebird uses structured schemas and validated inputs and outputs. TypeSafe AI's Jev currently evaluates headline identity and relevance with explicit probabilities. Schemas make those judgments usable—not infallible.",
    href: "/docs/connect#asset-engine", action: "Inspect the AI layer",
  },
  {
    id: "uncertainty", label: "Agent-ready signals", title: <>Know what supports it.<br />Know when to recheck.</>,
    description: "Our signal design pairs supporting data with confidence and expiration. Today, stock setups expose evidence, lifecycle state and expiry; semantic judgments expose probabilities and provenance. Agents can apply their own checks while we develop broader predictive screening.",
    href: "/docs/connect#stock-screener", action: "Explore the signal contract",
  },
];

function StoryIllustration({ index }: { index: number }) {
  if (index === 0) return <div className="rb-home-story-art rb-home-catalog-art" aria-hidden="true">
    <span className="rb-home-art-kicker"><Newspaper size={15} /> The first data feeds</span>
    <strong>2,116</strong>
    <span className="rb-home-art-caption">news topics across markets.<br />Source links stay attached.</span>
    <span className="rb-home-art-footnote">Coverage varies by asset. Not a live feed count.</span>
  </div>;

  if (index === 1) return <div className="rb-home-story-art rb-home-question-art" aria-hidden="true">
    <div className="rb-home-art-question"><span><FileQuestion size={16} /> Illustrative question / not evaluated</span><strong>Does this title refer<br />to Apple Inc.?</strong><small><Clock3 size={14} /> Headline-to-asset identity</small></div>
    <svg className="rb-home-question-branches" viewBox="0 0 500 100" fill="none"><path d="M250 0V32C250 62 115 40 115 80V100M250 32C250 62 385 40 385 80V100" /><path className="rb-home-flow-trace" d="M250 0V32C250 62 115 40 115 80V100" /></svg>
    <div className="rb-home-art-outcomes"><div><span>IDENTITY</span><p>The exact company<br />or cryptocurrency.</p></div><div><span>RELEVANCE</span><p>Asset-specific<br />market context.</p></div></div>
    <span className="rb-home-art-footnote">Illustrative questions. Not evaluated.</span>
  </div>;

  return <div className="rb-home-story-art rb-home-uncertainty-art" aria-hidden="true">
    <span className="rb-home-art-kicker"><ShieldCheck size={16} /> Before an agent acts</span>
    <div className="rb-home-art-check"><Newspaper size={18} /><span>Relevant reporting</span><Check size={16} /></div>
    <div className="rb-home-art-check"><Clock3 size={18} /><span>Freshness + coverage</span><Check size={16} /></div>
    <div className="rb-home-art-hold"><span className="rb-home-art-hold-dot" /> Missing or unrelated evidence</div>
    <svg className="rb-home-hold-line" viewBox="0 0 40 45" fill="none"><path d="M20 0V45" /><circle cx="20" cy="42" r="3" /></svg>
    <strong>Recheck before use.</strong>
    <span className="rb-home-art-footnote">Illustrative evidence check. No probability has been evaluated.</span>
  </div>;
}

/** The first illustration and every narrative are visible in server-rendered HTML. */
export default function LandingNarrative() {
  const [current, setCurrent] = useState(0);
  const articles = useRef<Array<HTMLElement | null>>([]);

  useEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    const visible = new Map<Element, number>();
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) visible.set(entry.target, entry.isIntersecting ? entry.intersectionRatio : 0);
      let next = -1;
      let greatest = 0;
      articles.current.forEach((article, index) => {
        const ratio = article ? visible.get(article) ?? 0 : 0;
        if (ratio > greatest) { greatest = ratio; next = index; }
      });
      if (next !== -1) setCurrent(next);
    }, { rootMargin: "-20% 0px -25% 0px", threshold: [0, 0.15, 0.35, 0.6, 1] });
    articles.current.forEach(article => { if (article) observer.observe(article); });
    return () => observer.disconnect();
  }, []);

  return <div className="rb-home-story-grid">
    <div className="rb-home-story-sticky">
      <div className="rb-home-story-stage" data-illustration={current}>
        <StoryIllustration index={current} />
      </div>
      <nav className="rb-home-story-progress" aria-label="Market evidence, type-safe AI and agent-ready signals">
        {STORIES.map((story, index) => <a key={story.id} href={`#home-story-${story.id}`} aria-current={current === index ? "step" : undefined} onClick={() => setCurrent(index)}><span aria-hidden="true">0{index + 1}</span><span>{story.label}</span></a>)}
      </nav>
    </div>
    <div className="rb-home-story-steps">
      {STORIES.map((story, index) => <article key={story.id} id={`home-story-${story.id}`} className="rb-home-story-step" ref={node => { articles.current[index] = node; }} aria-labelledby={`home-story-title-${story.id}`}>
        <div className="rb-home-story-inline-art"><StoryIllustration index={index} /></div>
        <div className="rb-home-story-copy" data-reveal>
          <span className="rb-home-story-number">0{index + 1} / {story.label}</span>
          <h3 id={`home-story-title-${story.id}`}>{story.title}</h3>
          <p>{story.description}</p>
          <a className="rb-home-text-link" href={story.href}>{story.action}<ArrowRight size={16} aria-hidden="true" /></a>
        </div>
      </article>)}
    </div>
  </div>;
}

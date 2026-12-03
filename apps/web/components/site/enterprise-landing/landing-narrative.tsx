"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, Clock3, FileQuestion, Newspaper, ShieldCheck } from "lucide-react";

const STORIES = [
  {
    id: "evidence", label: "Market evidence", title: <>See what changed.<br />Keep the evidence.</>,
    description: "Find stock and crypto developments worth a closer look. Measured moves, volume, volatility and liquidity sit beside source-linked, deduplicated news where available. Moves without matching news stay visible. Exact asset identities, timestamps and coverage gaps stay attached.",
    href: "/docs/data", action: "Explore the evidence",
  },
  {
    id: "question", label: "TypeSafe AI", title: <>Market moves and news.<br />Assessed together.</>,
    description: "TypeSafe AI's Jev assesses market evidence and linked reporting together for each asset. Ranked findings explain what changed, why it deserves attention and what would invalidate the assessment. Evidence, uncertainty and expiry stay visible. These are attention judgments, not price forecasts.",
    href: "/app/stocks", action: "Explore the findings",
  },
  {
    id: "uncertainty", label: "For people + agents", title: <>One shared assessment.<br />Ready to inspect.</>,
    description: "People explore findings in the workspace and ASK RAREBIRD inside the app. Agents read the exact same persisted Jev assessments through rarebird_attention over MCP or REST. IDs, sources, coverage and expiry travel with each finding. Reads and questions never invoke a model.",
    href: "/docs/quickstart", action: "Connect your agent",
  },
];

function StoryIllustration({ index }: { index: number }) {
  if (index === 0) return <div className="rb-home-story-art rb-home-catalog-art" aria-hidden="true">
    <span className="rb-home-art-kicker"><Newspaper size={15} /> Source-linked reporting</span>
    <strong>2,116</strong>
    <span className="rb-home-art-caption">news topics across markets.<br />Source links stay attached.</span>
    <span className="rb-home-art-footnote">Coverage varies by asset. Not a live feed count.</span>
  </div>;

  if (index === 1) return <div className="rb-home-story-art rb-home-question-art" aria-hidden="true">
    <div className="rb-home-art-question"><span><FileQuestion size={16} /> Illustrative assessment / not live</span><strong>What changed<br />for this asset?</strong><small><Clock3 size={14} /> Jev · market evidence + news</small></div>
    <svg className="rb-home-question-branches" viewBox="0 0 500 100" fill="none"><path d="M250 0V32C250 62 115 40 115 80V100M250 32C250 62 385 40 385 80V100" /><path className="rb-home-flow-trace" d="M250 0V32C250 62 115 40 115 80V100" /></svg>
    <div className="rb-home-art-outcomes"><div><span>WHAT + WHY</span><p>The change and why<br />it merits attention.</p></div><div><span>INVALIDATION</span><p>What would change<br />the assessment.</p></div></div>
    <span className="rb-home-art-footnote">Illustrative structure. No asset has been assessed here.</span>
  </div>;

  return <div className="rb-home-story-art rb-home-uncertainty-art" aria-hidden="true">
    <span className="rb-home-art-kicker"><ShieldCheck size={16} /> Before using a finding</span>
    <div className="rb-home-art-check"><Newspaper size={18} /><span>Market + news evidence</span><Check size={16} /></div>
    <div className="rb-home-art-check"><Clock3 size={18} /><span>Coverage + expiry</span><Check size={16} /></div>
    <div className="rb-home-art-hold"><span className="rb-home-art-hold-dot" /> Missing evidence stays explicit</div>
    <svg className="rb-home-hold-line" viewBox="0 0 40 45" fill="none"><path d="M20 0V45" /><circle cx="20" cy="42" r="3" /></svg>
    <strong>Recheck before use.</strong>
    <span className="rb-home-art-footnote">Illustrative checks, not a live finding. No scores are shown.</span>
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
      <nav className="rb-home-story-progress" aria-label="Market evidence, TypeSafe AI and shared assessments for people and agents">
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

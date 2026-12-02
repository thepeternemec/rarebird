"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, Clock3, FileQuestion, Newspaper, ShieldCheck } from "lucide-react";

const STORIES = [
  {
    id: "evidence", label: "Real-world feeds", title: <>Start with the real world.<br />Keep the sources.</>,
    description: "Rarebird collects stock and crypto headlines with source links, publisher names and publication times. Its first news catalog spans 2,030 assets, with coverage that varies by asset. Broader real-world feeds are the direction—not today’s coverage.",
    href: "/app/stocks", action: "Explore the evidence",
  },
  {
    id: "question", label: "TypeSafe AI", title: <>Turn a real question<br />into something you can test.</>,
    description: "Define one future event, a deadline and observable yes/no criteria. An explicit Jev API request brings fresh collected headlines to TypeSafe AI to evaluate the question. That is the prediction foundation we’re building on.",
    href: "#prediction-engine", action: "Follow the question",
  },
  {
    id: "uncertainty", label: "Probability + sources", title: <>A probability to question.<br />Sources to follow.</>,
    description: "Inspect an experimental probability alongside the source links, forecast window and limits. Evidence links show what the model was given—not proof of a future outcome. Missing, stale or unrelated evidence can mean no estimate.",
    href: "/docs/connect#jev-predictions", action: "Understand the limits",
  },
];

function StoryIllustration({ index }: { index: number }) {
  if (index === 0) return <div className="rb-home-story-art rb-home-catalog-art" aria-hidden="true">
    <span className="rb-home-art-kicker"><Newspaper size={15} /> The first data feeds</span>
    <strong>2,030</strong>
    <span className="rb-home-art-caption">stock + crypto topics.<br />Source links stay attached.</span>
    <span className="rb-home-art-footnote">Coverage varies by asset. Not a live feed count.</span>
  </div>;

  if (index === 1) return <div className="rb-home-story-art rb-home-question-art" aria-hidden="true">
    <div className="rb-home-art-question"><span><FileQuestion size={16} /> Illustrative question / not evaluated</span><strong>Will NVIDIA raise its<br />revenue guidance?</strong><small><Clock3 size={14} /> Within the next 30 days</small></div>
    <svg className="rb-home-question-branches" viewBox="0 0 500 100" fill="none"><path d="M250 0V32C250 62 115 40 115 80V100M250 32C250 62 385 40 385 80V100" /><path className="rb-home-flow-trace" d="M250 0V32C250 62 115 40 115 80V100" /></svg>
    <div className="rb-home-art-outcomes"><div><span>YES</span><p>A public increase<br />before the deadline.</p></div><div><span>NO</span><p>No such increase<br />before the deadline.</p></div></div>
    <span className="rb-home-art-footnote">A question definition. Not a forecast.</span>
  </div>;

  return <div className="rb-home-story-art rb-home-uncertainty-art" aria-hidden="true">
    <span className="rb-home-art-kicker"><ShieldCheck size={16} /> Evidence before an estimate</span>
    <div className="rb-home-art-check"><Newspaper size={18} /><span>Relevant reporting</span><Check size={16} /></div>
    <div className="rb-home-art-check"><Clock3 size={18} /><span>Freshness + coverage</span><Check size={16} /></div>
    <div className="rb-home-art-hold"><span className="rb-home-art-hold-dot" /> Missing or unrelated evidence</div>
    <svg className="rb-home-hold-line" viewBox="0 0 40 45" fill="none"><path d="M20 0V45" /><circle cx="20" cy="42" r="3" /></svg>
    <strong>No estimate.</strong>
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
      <nav className="rb-home-story-progress" aria-label="Real-world feeds, TypeSafe AI and source-linked probabilities">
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

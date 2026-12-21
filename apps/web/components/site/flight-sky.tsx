"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export default function FlightSky() {
  const sky = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const node = sky.current;
    if (!node) return;
    // CSS moves the clouds. Only wake the layers while this sky is on screen.
    let inView = true;
    const sync = () => setVisible(inView && !document.hidden);
    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      sync();
    });
    observer?.observe(node);
    document.addEventListener("visibilitychange", sync);
    sync();
    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  const label = paused ? "Play cloud motion" : "Pause cloud motion";
  return <>
    <div className="flight-sky" ref={sky} aria-hidden="true" data-moving={visible && !paused}>
      <img alt="" src="/brand/blue-sky.webp" fetchPriority="high" width="1717" height="916" />
      <span /><span /><span />
      <div className="flight-wind">
        <div className="flight-cloud" />
        <div className="flight-cloud" />
      </div>
    </div>
    <button className="flight-sky-toggle" disabled={!visible} type="button" aria-label={label} title={label}
      onClick={() => setPaused(value => !value)}>
      {paused ? <Play size={14} fill="currentColor" /> : <Pause size={14} fill="currentColor" />}
    </button>
  </>;
}

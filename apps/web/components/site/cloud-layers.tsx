"use client";

import { useEffect, useRef, useState } from "react";

export type SkyScene = "home" | "cover" | "app" | "bar" | "ribbon";

export function CloudLayers({ variant, paused, onVisibility }: {
  variant: SkyScene;
  paused: boolean;
  onVisibility?: (visible: boolean) => void;
}) {
  const sky = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = sky.current;
    if (!node) return;
    // CSS moves the clouds. Only wake the layers while this sky is on screen.
    let inView = true;
    const sync = () => {
      const shown = inView && !document.hidden;
      setVisible(shown);
      onVisibility?.(shown);
    };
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
  }, [onVisibility]);

  return <div className="flight-sky" data-scene={variant} ref={sky} aria-hidden="true" data-moving={visible && !paused}>
    {variant !== "ribbon" && <><span /><span /><span /></>}
    <div className="flight-wind">
      <div className="flight-cloud" />
      <div className="flight-cloud" />
    </div>
  </div>;
}

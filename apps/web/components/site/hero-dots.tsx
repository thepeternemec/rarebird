"use client";

import { useState } from "react";
import { Pause, Play } from "lucide-react";

export function HeroDots() {
  const [paused, setPaused] = useState(false);
  return <>
    <div className={`flight-dots${paused ? " is-paused" : ""}`} aria-hidden="true">
      <svg className="flight-dot-wave" viewBox="0 0 1680 880" fill="none" preserveAspectRatio="none">
        <path d="M250 790 C680 766 708 683 901 414 S1120 282 1226 417 S1406 -85 1710 62" />
        <path d="M600 744 C1070 906 947 420 1252 461 S1420 626 1720 434" />
      </svg>
    </div>
    <button className="flight-motion-toggle" type="button" aria-label={paused ? "Resume dot animation" : "Pause dot animation"} aria-pressed={paused} onClick={() => setPaused(value => !value)}>
      {paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
    </button>
  </>;
}

"use client";

import { useState } from "react";
import { Pause, Play } from "lucide-react";

export function HeroDots() {
  const [paused, setPaused] = useState(false);
  return <>
    <div className={`flight-dots${paused ? " is-paused" : ""}`} aria-hidden="true">
      {["left", "right"].map(side => <svg className={`flight-dot-wave flight-dot-wave-${side}`} key={side} viewBox="0 0 600 560" fill="none" preserveAspectRatio="xMidYMid slice">
        {Array.from({ length: 24 }, (_, row) => <path key={row} style={{ animationDelay: `${row * -0.23}s`, opacity: .25 + (row % 5) * .14 }}
          d={`M -100 ${120 + row * 12} C 80 ${-70 + row * 13}, 170 ${410 + row * 7}, 300 ${220 + row * 9} S 490 ${10 + row * 16}, 700 ${160 + row * 12}`} />)}
      </svg>)}
    </div>
    <button className="flight-motion-toggle" type="button" aria-label={paused ? "Resume dot animation" : "Pause dot animation"} aria-pressed={paused} onClick={() => setPaused(value => !value)}>
      {paused ? <Play size={12} aria-hidden="true" /> : <Pause size={12} aria-hidden="true" />}{paused ? "Resume motion" : "Pause motion"}
    </button>
  </>;
}

"use client";

import { Pause, Play } from "lucide-react";
import { useState } from "react";
import { CloudLayers, type SkyScene } from "./cloud-layers";

export default function FlightSky({ variant = "home" }: { variant?: Exclude<SkyScene, "ribbon"> }) {
  const [visible, setVisible] = useState(false);
  const [paused, setPaused] = useState(false);
  const label = paused ? "Play cloud motion" : "Pause cloud motion";
  return <>
    <CloudLayers variant={variant} paused={paused} onVisibility={setVisible} />
    <button className="flight-sky-toggle" data-scene={variant} disabled={!visible} type="button" aria-label={label} title={label}
      onClick={() => setPaused(value => !value)}>
      {paused ? <Play size={14} fill="currentColor" /> : <Pause size={14} fill="currentColor" />}
    </button>
  </>;
}

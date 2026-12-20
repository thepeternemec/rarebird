"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";

// Illustration coordinates, independent of the live feed. Sampled every 3 units
// across x = 90…870 of the 900 × 550 terrain, including both marker positions.
const ridge = [
  395,393,386,386,384,389,388,388,390,387,383,389,386,383,388,381,381,378,377,377,
  377,376,374,371,365,357,362,356,353,349,345,342,340,334,336,339,339,340,342,340,
  342,343,343,343,345,347,346,343,339,339,339,329,327,324,315,317,320,316,308,306,
  307,303,293,291,291,293,290,294,296,296,291,297,300,300,298,290,287,286,284,280,
  278,272,265,268,267,268,269,270,273,273,277,279,274,275,276,283,284,283,284,286,
  282,284,287,286,287,286,286,290,292,292,285,286,283,283,283,279,282,283,276,277,
  277,273,270,267,266,269,272,271,269,262,261,263,270,272,271,267,265,264,256,254,
  247,238,234,229,224,220,218,220,218,220,221,215,204,198,202,199,200,204,199,208,
  211,210,208,207,210,205,200,204,203,205,201,200,193,191,188,185,186,186,172,170,
  170,167,169,179,179,177,177,171,164,163,157,156,154,153,151,147,153,161,153,155,
  158,159,156,153,150,147,149,152,151,146,151,157,155,154,163,172,172,177,178,184,
  184,193,196,197,198,198,197,196,196,197,194,197,197,196,195,194,196,199,200,197,
  199,203,203,212,214,212,206,207,208,203,197,201,201,196,202,194,190,186,184,189,
  188,
];

function height(x: number) {
  const pos = (x - 90) / 3;
  const i = Math.floor(pos);
  return ridge[i] + (ridge[i + 1] - ridge[i]) * (pos - i);
}

function draw(ctx: CanvasRenderingContext2D, image: HTMLImageElement, time: number) {
  ctx.clearRect(0, 0, 900, 550);
  const progress = (time % 5.4) / 5.4;
  const x = 144 + progress * 714;
  // Smooth the moving light over the fine teeth without flattening the trail.
  const y = (height(x - 6) + 2 * height(x - 3) + 3 * height(x) + 2 * height(x + 3) + height(x + 6)) / 9;
  const hue = 264 - 104 * Math.min(1, Math.max(0, (x - 288) / (675 - 288)));
  const color = (alpha: number) => `hsla(${hue}, 100%, 73%, ${alpha})`;

  // Light only the existing mesh. The trailing band reaches the foreground
  // a little later than the crest, giving the terrain depth as the signal passes.
  ctx.globalAlpha = Math.min(1, progress * 10, (1 - progress) * 10);
  const wave = ctx.createLinearGradient(x - 225, y, x + 120, y + 100);
  wave.addColorStop(0, "transparent");
  wave.addColorStop(.24, "rgba(0,0,0,.24)");
  wave.addColorStop(.44, "transparent");
  wave.addColorStop(.6, "rgba(0,0,0,.85)");
  wave.addColorStop(.72, "rgba(0,0,0,.38)");
  wave.addColorStop(1, "transparent");
  ctx.fillStyle = wave;
  ctx.fillRect(0, 0, 900, 550);
  ctx.globalCompositeOperation = "source-in";
  ctx.drawImage(image, 0, 0, 900, 550);
  ctx.globalCompositeOperation = "source-over";

  // The trace, both rings and the drifting points share one pausable clock.
  const glow = ctx.createRadialGradient(x, y, 0, x, y, 46);
  glow.addColorStop(0, "#fff");
  glow.addColorStop(.18, color(.75));
  glow.addColorStop(1, color(0));
  ctx.fillStyle = glow;
  ctx.fillRect(x - 46, y - 46, 92, 92);

  const tail = ctx.createLinearGradient(x - 116, 0, x, 0);
  tail.addColorStop(0, color(0));
  tail.addColorStop(.65, color(1));
  tail.addColorStop(1, "#fff");
  ctx.beginPath();
  for (let i = Math.max(90, Math.ceil((x - 116) / 3) * 3); i < x; i += 3) ctx.lineTo(i, height(i));
  ctx.lineTo(x, y);
  ctx.lineWidth = 2.8;
  ctx.lineJoin = "round";
  ctx.strokeStyle = tail;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, 5, 0, Math.PI * 2);
  ctx.fillStyle = "#fff";
  ctx.fill();

  for (const pin of [288, 675]) {
    const age = (x - pin) / 165;
    if (age < 0 || age > 1) continue;
    ctx.globalAlpha = (1 - age) ** 2;
    ctx.strokeStyle = pin === 288 ? "#c4a4ff" : "#71ffde";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(pin, height(pin), 9 + 64 * age, 0, Math.PI * 2);
    ctx.stroke();
  }

  for (let i = 0; i < 80; i++) {
    const px = 196 + (i * 83) % 625;
    const age = (i * .618 + time / (2 + (i % 5) * .5)) % 1;
    const py = height(px) - age * (42 + i % 8 * 12);
    ctx.globalAlpha = Math.sin(age * Math.PI) * .8;
    ctx.fillStyle = px < 360 ? "#cab1ff" : px < 540 ? "#8cc9ff" : "#72ffe4";
    ctx.fillRect(px + 10 * age, py, i % 3 + 1, i % 3 + 1);
  }
  ctx.globalAlpha = 1;
}

export default function TerrainMotion() {
  const layer = useRef<HTMLCanvasElement>(null);
  const elapsed = useRef(0);
  const [paused, setPaused] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const canvas = layer.current;
    const image = canvas?.parentElement?.querySelector("img");
    const ctx = canvas?.getContext("2d");
    if (!canvas || !image || !ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    let frame = 0;
    let previous = 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (now - previous < 1000 / 30 - 1) return;
      if (previous) elapsed.current += Math.min(100, now - previous) / 1000;
      previous = now;
      draw(ctx, image, elapsed.current);
    };
    const sync = () => {
      cancelAnimationFrame(frame);
      previous = 0;
      const available = !reduced.matches && image.naturalWidth > 0;
      setReady(available);
      if (!available || !visible || document.hidden) return;
      const width = Math.min(1080, Math.round(canvas.clientWidth * window.devicePixelRatio));
      if (width && canvas.width !== width) {
        canvas.width = width;
        canvas.height = Math.round(width * 550 / 900);
        ctx.setTransform(width / 900, 0, 0, canvas.height / 550, 0, 0);
        draw(ctx, image, elapsed.current);
      }
      if (!paused) frame = requestAnimationFrame(tick);
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    const resize = new ResizeObserver(sync);
    observer.observe(canvas);
    resize.observe(canvas);
    image.addEventListener("load", sync);
    document.addEventListener("visibilitychange", sync);
    reduced.addEventListener("change", sync);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      resize.disconnect();
      image.removeEventListener("load", sync);
      document.removeEventListener("visibilitychange", sync);
      reduced.removeEventListener("change", sync);
    };
  }, [paused]);

  return <>
    <canvas width={900} height={550} ref={layer} className="flight-flow" aria-hidden="true" />
    {ready && <button type="button" className="flight-motion" aria-label={paused ? "Play signal animation" : "Pause signal animation"}
      onClick={() => setPaused(value => !value)}>
      {paused ? <Play size={15} fill="currentColor" /> : <Pause size={15} fill="currentColor" />}
    </button>}
  </>;
}

"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";

// The two crests twist around a shared crossing. All strands use the same
// gradient and coordinate system regardless of the backing canvas size.
function ribbon(ctx: CanvasRenderingContext2D, strands: number) {
  // Paint light spill at a fraction of the display resolution. Upscaling
  // softens the edges without a full-frame blur or a shadow on each strand.
  const buffer = document.createElement("canvas");
  buffer.width = 144;
  buffer.height = 78;
  const light = buffer.getContext("2d");
  light?.setTransform(buffer.width / 1200, 0, 0, buffer.height / 650, 0, 0);
  const silk = ctx.createLinearGradient(180, 0, 1200, 0);
  silk.addColorStop(0, "#5825cc00");
  silk.addColorStop(.28, "#9968ff");
  silk.addColorStop(.51, "#d0a6ff");
  silk.addColorStop(.66, "#697aff");
  silk.addColorStop(.79, "#52edd9");
  silk.addColorStop(.92, "#8dffdb");
  silk.addColorStop(1, "#a9afff");
  ctx.lineCap = "round";
  if (light) {
    light.strokeStyle = silk;
    light.globalCompositeOperation = "lighter";
  }

  return (time: number, tilt: number) => {
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#040404";
    ctx.fillRect(0, 0, 1200, 650);
    ctx.globalCompositeOperation = "lighter";
    const crest = 714 + 66 * Math.sin(time * .64);
    const peak = 1084 + 56 * Math.sin(time * .74 + 1);
    const twist = 335 + 54 * Math.sin(time * .91) + tilt;
    const left = 230 + 60 * Math.sin(time * .87 + .4) + tilt;
    const right = 106 + 48 * Math.sin(time * .97 + 2.7) - tilt;
    const crossing = 874 + 44 * Math.sin(time * .77);
    const glow = (x: number, y: number, color: string) => {
      const halo = ctx.createRadialGradient(x, y, 0, x, y, 260);
      halo.addColorStop(0, color);
      halo.addColorStop(.5, color + "50");
      halo.addColorStop(1, color + "00");
      ctx.fillStyle = halo;
      ctx.fillRect(x - 260, y - 260, 520, 520);
    };
    glow(crest, left + 40, "#48217d");
    glow(peak, right + 56, "#105643");
    glow(crossing, twist, "#162a77");

    light?.clearRect(0, 0, 1200, 650);
    ctx.strokeStyle = silk;
    // Negative indices are the two dotted trails beyond the folds.
    for (let i = strands; i >= -2; i--) {
      const u = i < 0 ? (i === -1 ? -.13 : 1.12) : i / strands;
      const v = i < 0 ? u : (1 - Math.cos(u * Math.PI)) / 2;
      const x = crest - v * 120;
      const y = left + v * (310 - 45 * Math.sin(time * .87)) + 25 * u;
      const z = right + v * (295 - 44 * Math.sin(time * .97)) + 20 * u;
      const mid = twist + (1 - v) * 55;
      const bend = 64 * Math.sin(time * .84 + u * 3);
      const line = new Path2D();
      line.moveTo(140, 605 - u * 195);
      line.bezierCurveTo(455, 590 - u * 230 + bend, x - 165, y, x, y);
      line.bezierCurveTo(x + (crossing - x) * .55, y, crossing - 36, mid, crossing, mid);
      line.bezierCurveTo(crossing + (peak - crossing) * .48, mid, peak - (peak - crossing) * .52, z, peak, z);
      line.bezierCurveTo(peak + 93, z, 1190, z + 128 - v * 220 + bend, 1290, 175);
      if (i < 0) {
        ctx.setLineDash([.2, 15]);
        ctx.lineDashOffset = -time * (i === -1 ? 42 : 30);
        ctx.lineWidth = 2.4;
        ctx.globalAlpha = .85;
        ctx.stroke(line);
        ctx.setLineDash([]);
        continue;
      }
      if (light && i % 2 === 0) {
        light.lineWidth = 20;
        light.globalAlpha = i === 0 ? .16 : .04;
        light.stroke(line);
      }
      ctx.lineWidth = i === 0 ? 2 : 1;
      ctx.globalAlpha = .3 + .28 * (1 - v) + .12 * Math.sin(time * 2 - u * 10);
      ctx.stroke(line);
      if (i % 6 === 0) {
        ctx.setLineDash([2, 193 + i]);
        ctx.lineDashOffset = -time * (112 + i) - i * 27;
        ctx.lineWidth = 2.8;
        ctx.globalAlpha = .95;
        ctx.stroke(line);
        ctx.setLineDash([]);
      }
    }
    if (light) {
      ctx.globalAlpha = 1;
      ctx.drawImage(buffer, 0, 0, 1200, 650);
    }
  };
}

export function Wave({ paused, compact = false }: { paused: boolean; compact?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const elapsed = useRef(0);
  useEffect(() => {
    const node = canvas.current;
    if (!node || paused || !window.IntersectionObserver || !window.ResizeObserver) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false, frame = 0, last = 0, tilt = 0, target = 0;
    let draw: ReturnType<typeof ribbon> | undefined;
    let interval = 0, next = 0;
    function tick(now: number) {
      frame = requestAnimationFrame(tick);
      if (now < next - 1) return;
      next = Math.max(next + interval, now + interval * .5);
      if (last) elapsed.current += Math.min(now - last, 80) / 1000;
      last = now;
      tilt += (target - tilt) * .09;
      draw?.(elapsed.current, tilt);
    }
    const sync = () => {
      cancelAnimationFrame(frame);
      last = next = 0;
      if (reduce.matches) node.removeAttribute("data-active");
      if (!visible || document.hidden || reduce.matches) return;
      const width = node.clientWidth, height = node.clientHeight;
      if (!width || !height) return;
      const ctx = node.getContext("2d", { alpha: false });
      if (!ctx) return;
      // Cap raster work on high-density phones and ultrawide displays.
      const small = height < 400;
      const pixels = compact ? 180_000 : 1_200_000;
      const scale = Math.min(window.devicePixelRatio, 1.6, Math.sqrt(pixels / (width * height)));
      const w = Math.round(width * scale), h = Math.round(height * scale);
      if (!draw || node.width !== w || node.height !== h) {
        node.width = w;
        node.height = h;
        ctx.setTransform(w / 1200, 0, 0, h / 650, 0, 0);
        draw = ribbon(ctx, compact ? 18 : small ? 32 : 54);
        interval = 1000 / (compact ? 20 : small ? 24 : 30);
        draw(elapsed.current, tilt);
      }
      node.dataset.active = "";
      frame = requestAnimationFrame(tick);
    };
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); });
    const resize = new ResizeObserver(sync);
    observer.observe(node);
    resize.observe(node);
    const hero = node.closest(compact ? "header" : "section");
    const move = (event: PointerEvent) => {
      if (event.pointerType === "mouse" && visible && !reduce.matches)
        target = 48 * (event.clientY / window.innerHeight - .5);
    };
    const reset = () => { target = 0; };
    hero?.addEventListener("pointermove", move);
    hero?.addEventListener("pointerleave", reset);
    reduce.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      resize.disconnect();
      hero?.removeEventListener("pointermove", move);
      hero?.removeEventListener("pointerleave", reset);
      reduce.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [paused, compact]);
  return <canvas className="flight-ribbon" aria-hidden="true" ref={canvas} />;
}

export function HeroDots() {
  const [paused, setPaused] = useState(false);
  return <div className={`flight-art${paused ? " is-paused" : ""}`}>
    <div className="flight-halo" aria-hidden="true" />
    <svg className="flight-silk" aria-hidden="true" viewBox="0 0 960 640" fill="none">
      <defs>
        <linearGradient id="silk" x1="0" x2="960" gradientUnits="userSpaceOnUse">
          <stop stopColor="#9b69ff" stopOpacity="0" />
          <stop offset=".25" stopColor="#ab6aff" />
          <stop offset=".57" stopColor="#8c9aff" />
          <stop offset=".8" stopColor="#5dffe0" />
          <stop offset="1" stopColor="#36ecad" stopOpacity=".1" />
        </linearGradient>
      </defs>
      <g stroke="url(#silk)" strokeWidth="1">
        {Array.from({ length: 44 }, (_, i) =>
          <path key={i} opacity={.13 + .23 * (1 - i / 44)}
            d={`M0 ${575 - i * 6} C280 ${610 - i * 10} 315 ${80 + i * 8} 555 ${232 + i * 3} S790 ${530 - i * 8} 995 ${30 + i * 4}`} />)}
      </g>
    </svg>
    <div className="flight-coin" aria-hidden="true">
      <img alt="" src="/brand/rarebird-prism.webp" width="1180" height="1180" fetchPriority="high" />
      <i /><i />
    </div>
    <div className="flight-stars" aria-hidden="true">
      {Array.from({ length: 46 }, (_, i) => <i key={i} style={{
        left: `${(i * 197 + 61) % 103}%`, top: `${(i * i * 3 + i * 71 + 17) % 99}%`,
        animationDelay: `-${i % 7}s`,
      }} />)}
    </div>
    <button className="flight-motion-toggle" type="button" aria-label={paused ? "Resume animation" : "Pause animation"} aria-pressed={paused} onClick={() => setPaused(value => !value)}>
      {paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
    </button>
  </div>;
}

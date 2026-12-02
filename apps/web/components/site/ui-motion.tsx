"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

const EASE = "cubic-bezier(.22, 1, .36, 1)";

/** Direction-aware reveal keyframes. Nothing is ever fully hidden: the floor is
 *  .35 opacity, so server-rendered content stays legible before JavaScript runs. */
const VARIANTS: Record<string, Keyframe[]> = {
  up: [
    { opacity: ".35", transform: "translate3d(0, 34px, 0)" },
    { opacity: 1, transform: "translate3d(0, 0, 0)" },
  ],
  down: [
    { opacity: ".35", transform: "translate3d(0, -34px, 0)" },
    { opacity: 1, transform: "translate3d(0, 0, 0)" },
  ],
  left: [
    { opacity: ".35", transform: "translate3d(36px, 0, 0)" },
    { opacity: 1, transform: "translate3d(0, 0, 0)" },
  ],
  right: [
    { opacity: ".35", transform: "translate3d(-36px, 0, 0)" },
    { opacity: 1, transform: "translate3d(0, 0, 0)" },
  ],
  scale: [
    { opacity: ".35", transform: "scale(.94) translate3d(0, 18px, 0)" },
    { opacity: 1, transform: "scale(1) translate3d(0, 0, 0)" },
  ],
  blur: [
    { opacity: ".35", filter: "blur(12px)", transform: "translate3d(0, 26px, 0)" },
    { opacity: 1, filter: "blur(0px)", transform: "translate3d(0, 0, 0)" },
  ],
};

/** Progressive enhancement only: SSR content is never hidden pending JavaScript.
 *  [data-reveal]           reveals on scroll (optional value: up/down/left/right/scale/blur)
 *  [data-reveal-delay="n"] staggers siblings by n × 90ms
 *  [data-parallax="0.1"]   gently drifts a decorative layer with the scroll position */
export default function UIMotion() {
  const pathname = usePathname();
  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (preference.matches || !("IntersectionObserver" in window)) return;
    const animations = new Set<Animation>();

    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        if (preference.matches) continue;
        const element = entry.target as HTMLElement;
        const variant = VARIANTS[element.dataset.reveal || "up"] ?? VARIANTS.up;
        const step = Math.max(0, Math.min(Number(element.dataset.revealDelay) || 0, 8));
        const animation = element.animate(variant, {
          duration: 760, delay: step * 90, easing: EASE, fill: "backwards",
        });
        animations.add(animation);
        void animation.finished.then(() => animations.delete(animation)).catch(() => {});
      }
    }, { threshold: 0.12, rootMargin: "0px 0px -10% 0px" });
    // Content already on screen must not slide or fade when a page loads or a
    // route changes. Only elements below the fold animate as they scroll in.
    for (const element of document.querySelectorAll<HTMLElement>("[data-reveal]")) {
      if (element.getBoundingClientRect().top < window.innerHeight * 0.92) continue;
      observer.observe(element);
    }

    // Gentle, explicit parallax for decorative layers only. Runs on a single rAF loop.
    const layers = document.querySelectorAll<HTMLElement>("[data-parallax]");
    let raf = 0;
    const paint = () => {
      raf = 0;
      const viewport = window.innerHeight;
      for (const layer of layers) {
        const speed = Number(layer.dataset.parallax) || 0.1;
        const rect = layer.getBoundingClientRect();
        const center = (rect.top + rect.height / 2 - viewport / 2) / viewport;
        layer.style.transform = `translate3d(0, ${(-center * speed * 120).toFixed(1)}px, 0)`;
      }
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(paint); };
    if (layers.length) {
      window.addEventListener("scroll", schedule, { passive: true });
      window.addEventListener("resize", schedule, { passive: true });
      paint();
    }

    const stop = () => {
      if (!preference.matches) return;
      observer.disconnect();
      animations.forEach(animation => animation.cancel());
      if (layers.length) {
        window.removeEventListener("scroll", schedule);
        window.removeEventListener("resize", schedule);
        if (raf) cancelAnimationFrame(raf);
        layers.forEach(layer => { layer.style.transform = ""; });
      }
    };
    preference.addEventListener("change", stop);
    return () => {
      observer.disconnect();
      animations.forEach(animation => animation.cancel());
      if (layers.length) {
        window.removeEventListener("scroll", schedule);
        window.removeEventListener("resize", schedule);
        if (raf) cancelAnimationFrame(raf);
      }
      preference.removeEventListener("change", stop);
    };
  }, [pathname]);
  return null;
}

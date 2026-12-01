"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/** Progressive enhancement only: SSR content is never hidden pending JavaScript. */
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
        const animation = entry.target.animate(
          [{ opacity: .72, transform: "translateY(16px)" }, { opacity: 1, transform: "none" }],
          { duration: 650, easing: "cubic-bezier(.22,1,.36,1)" },
        );
        animations.add(animation);
        void animation.finished.then(() => animations.delete(animation)).catch(() => {});
      }
    }, { threshold: .08 });
    document.querySelectorAll("[data-reveal]").forEach(element => observer.observe(element));
    const stop = () => {
      if (!preference.matches) return;
      observer.disconnect();
      animations.forEach(animation => animation.cancel());
    };
    preference.addEventListener("change", stop);
    return () => {
      observer.disconnect();
      animations.forEach(animation => animation.cancel());
      preference.removeEventListener("change", stop);
    };
  }, [pathname]);
  return null;
}

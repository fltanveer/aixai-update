"use client";

import { useEffect } from "react";

/**
 * Every SMIL-animated drawing on the page keeps its own clock: it plays while on screen,
 * pauses while off screen, and under reduced motion stands still on a representative frame.
 */
const STILL: Record<string, number> = { "rt-sub": 3.8, "rt-own": 0.95 };

export default function SmilPause() {
  useEffect(() => {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const svgs = [...document.querySelectorAll<SVGSVGElement>("main svg")].filter(
      (s) => s.ownerSVGElement === null && s.querySelector("animate, animateMotion, animateTransform"),
    );
    if (reduce) {
      svgs.forEach((sv) => { sv.pauseAnimations(); sv.setCurrentTime(STILL[sv.id] ?? 1.5); });
      return;
    }
    const visible = new IntersectionObserver((entries) =>
      entries.forEach((e) => { const sv = e.target as SVGSVGElement; e.isIntersecting ? sv.unpauseAnimations() : sv.pauseAnimations(); }),
    );
    svgs.forEach((sv) => visible.observe(sv));
    return () => visible.disconnect();
  }, []);
  return null;
}

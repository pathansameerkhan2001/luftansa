"use client";

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { revealClass, type RevealState } from "./reveal-classes";

export { revealClass, type RevealState } from "./reveal-classes";

/**
 * Scroll-reveal without an animation library: the one reveal system of the site.
 *
 * Content is visible by default (server HTML, no JavaScript, reduced motion,
 * or already on screen when the page loads). Only content that is still below
 * the fold after hydration is hidden, then revealed once, when it scrolls into
 * view (never again on later scrolls), so nothing ever flashes and nothing can
 * stay hidden. Only opacity and transform change: no layout shift.
 */
export function useReveal(ref: RefObject<HTMLElement | null>, threshold = 0.15): RevealState {
  const [state, setState] = useState<RevealState>("idle");
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (el.getBoundingClientRect().top < window.innerHeight * 0.9) return; // already in view: no animation
    let revealed = false;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) {
          if (!revealed) setState("hidden");
          return;
        }
        revealed = true;
        setState("shown");
        io.disconnect();
      },
      { threshold, rootMargin: "0px 0px -6% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ref, threshold]);
  return state;
}

export function Reveal({
  children,
  className = "",
  delayMs = 0,
  as: Tag = "div",
  self = true,
}: {
  children: ReactNode;
  className?: string;
  delayMs?: number;
  as?: "div" | "li" | "header";
  /** false: the element itself stays put and only orchestrates its REVEAL_CHILD / REVEAL_LINE children. */
  self?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const state = useReveal(ref);
  return (
    <Tag
      ref={ref as RefObject<never>}
      className={`group/reveal ${className} ${self ? revealClass(state) : ""}`}
      style={self && state === "shown" && delayMs ? { transitionDelay: `${delayMs}ms` } : undefined}
      data-reveal={state}
    >
      {children}
    </Tag>
  );
}

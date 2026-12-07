"use client";

import { useEffect } from "react";

/**
 * Scroll reveals for the whole site, from one small observer (no animation
 * library). Server Components opt in with attributes only:
 *
 *   data-reveal           the element fades and rises in once as it enters the viewport
 *   data-reveal-stagger   its children do, one after another (cards in a grid)
 *
 * Nothing is hidden in the HTML: content is visible without JavaScript. On the
 * client, only elements that start below the fold are armed (hidden) and they
 * are revealed before they come into view, so above-the-fold content (and the
 * hero, the page's largest paint) is never delayed. Opacity and transform only:
 * no layout shift. Off for visitors who prefer reduced motion. Each element is
 * observed until it is shown, then released (no work after that).
 */
const SELECTOR = "[data-reveal], [data-reveal-stagger]";
/** Longest transition plus the largest stagger delay (globals.css), then the attribute is removed. */
const CLEANUP_MS = 1300;

export function RevealObserver() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
    const root = document.documentElement;
    root.dataset.motion = "on";

    const targets = (el: Element): HTMLElement[] =>
      el.hasAttribute("data-reveal-stagger") ? (Array.from(el.children) as HTMLElement[]) : [el as HTMLElement];

    const show = (el: Element) => {
      targets(el).forEach((t, i) => {
        t.style.setProperty("--i", String(i));
        t.dataset.revealState = "shown";
      });
      window.setTimeout(() => {
        for (const t of targets(el)) {
          delete t.dataset.revealState;
          t.style.removeProperty("--i");
        }
      }, CLEANUP_MS);
    };

    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          io.unobserve(e.target);
          show(e.target);
        }
      },
      // Start just before the element enters, so the movement is seen but nothing waits.
      { rootMargin: "0px 0px -6% 0px", threshold: 0.01 },
    );

    const arm = (el: Element) => {
      if ((el as HTMLElement).dataset.revealArmed) return;
      (el as HTMLElement).dataset.revealArmed = "1";
      // Already on screen (or above it): leave it exactly as rendered.
      if (el.getBoundingClientRect().top < window.innerHeight) return;
      for (const t of targets(el)) t.dataset.revealState = "hidden";
      io.observe(el);
    };

    const scan = (node: ParentNode) => {
      if (node instanceof Element && node.matches(SELECTOR)) arm(node);
      node.querySelectorAll(SELECTOR).forEach(arm);
    };
    scan(document);

    // Client-side navigation inserts new pages: arm their elements before they paint.
    const mo = new MutationObserver((records) => {
      for (const r of records) r.addedNodes.forEach((n) => n instanceof Element && scan(n));
    });
    mo.observe(document.body, { childList: true, subtree: true });

    return () => {
      io.disconnect();
      mo.disconnect();
      delete root.dataset.motion;
    };
  }, []);

  return null;
}

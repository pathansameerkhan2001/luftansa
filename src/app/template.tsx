"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

/**
 * Page transition: when the visitor moves to another page inside the site, the
 * new page fades in (opacity only, 240ms: no movement, no layout shift, never
 * blocks clicks). The first page load is not animated, so the hero image and
 * first content paint straight away. Off under prefers-reduced-motion
 * (globals.css).
 */
let firstPageShown = false;

export default function Template({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  // Before the browser paints the new page, so it never flashes in at full opacity first.
  useLayoutEffect(() => {
    if (!firstPageShown) {
      firstPageShown = true;
      return;
    }
    ref.current?.setAttribute("data-page-enter", "");
  }, []);
  return (
    <div ref={ref} data-page>
      {children}
    </div>
  );
}

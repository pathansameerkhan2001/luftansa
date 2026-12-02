import type { CSSProperties } from "react";

/**
 * Class helpers for the reveal system (plain module: usable from Server and
 * Client Components alike; values exported from a "use client" file would
 * reach the server only as client references). The <Reveal> component and
 * useReveal hook live in Reveal.tsx.
 *
 * Every transition lists `translate` and `scale` explicitly: Tailwind v4's
 * translate-* and scale-* utilities set those properties, not `transform`.
 */

export type RevealState = "idle" | "hidden" | "shown";

const LUXE = "ease-[cubic-bezier(0.22,1,0.36,1)]";

/** Classes for a revealing element (fade + gentle rise). */
export function revealClass(state: RevealState): string {
  if (state === "hidden") return "translate-y-6 opacity-0";
  if (state === "shown") return `translate-y-0 opacity-100 transition-[opacity,transform,translate,scale] duration-[900ms] ${LUXE}`;
  return "";
}

/**
 * A child of a <Reveal> that rises in on its own beat (add a delay class such
 * as "delay-150"): hidden only while the parent Reveal is "hidden".
 */
export const REVEAL_CHILD = `transition-[opacity,translate] duration-[900ms] ${LUXE} group-data-[reveal=hidden]/reveal:translate-y-4 group-data-[reveal=hidden]/reveal:opacity-0 motion-reduce:transition-none`;

/** A gold hairline inside a <Reveal> that draws outward from its centre (or from one end with an origin-* class). */
export const REVEAL_LINE = `transition-[scale] duration-[1100ms] ${LUXE} delay-200 group-data-[reveal=hidden]/reveal:scale-x-0 motion-reduce:transition-none`;

/** Inline transition delay for the n-th item of a staggered group (capped, so long lists never wait). */
export const staggerDelay = (i: number, stepMs = 90, max = 4, baseMs = 0): CSSProperties => ({ transitionDelay: `${baseMs + Math.min(i, max) * stepMs}ms` });

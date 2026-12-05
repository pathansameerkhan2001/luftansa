"use client";

import { usePathname } from "next/navigation";
import type { CSSProperties } from "react";
import { boxStyle } from "./hummingbird-flight";
import { BIRD, BIRD_PARTS as P, BRANCHES, isPrivatePath, type BranchName } from "./hummingbird-journey";
import styles from "./hummingbird-scene.module.css";

/**
 * A flowering branch of the site-wide hummingbird journey, placed by a page in
 * its own open space (a side gutter, beside a section heading). Decorative:
 * hidden from assistive technology, takes no clicks, absolutely positioned
 * (the page's layout never moves). The hummingbird (HummingbirdJourney.tsx)
 * finds every branch on the page and flies between them.
 *
 * Every branch grows on the LEFT of the content, never mirrored: the bird
 * comes in from the right and perches facing left (hummingbird-journey.ts).
 * `primary`: the page's main branch, where the still bird perches when the
 * journey cannot play (reduced motion, no JavaScript). Sizes follow the one
 * bird scale per screen size (hummingbird-scene.module.css). Never in admin.
 */
export function BotanicalBranch({ variant = "spray", primary = false, className = "" }: { variant?: BranchName; primary?: boolean; className?: string }) {
  const pathname = usePathname();
  if (isPrivatePath(pathname)) return null;
  const b = BRANCHES[variant];
  const birdBox = boxStyle(BIRD, b);
  const part = (layer: (typeof P)[keyof typeof P]) => (
    // eslint-disable-next-line @next/next/no-img-element -- static artwork layer from public/ (vector)
    <img src={layer.src} alt="" draggable={false} decoding="async" style={boxStyle(layer, BIRD)} />
  );
  return (
    <div
      aria-hidden="true"
      className={`${styles.branch} ${className}`}
      style={{ "--hb-w": b.width, aspectRatio: `${b.width} / ${b.height}` } as CSSProperties}
      data-hb-branch={variant}
      data-hb-primary={primary ? "" : undefined}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- static artwork from public/ (vector) */}
      <img src={b.src} alt="" draggable={false} decoding="async" loading="lazy" style={{ left: 0, top: 0, width: "100%", height: "100%" }} />
      {primary ? (
        <span className={styles.staticBird} style={birdBox}>
          {part(P.feet)}
          {part(P.body)}
          {part(P.head)}
          {part(P.fold)}
        </span>
      ) : null}
    </div>
  );
}

/**
 * The sprig of a page header below a breadcrumb (PageHeader), clear of it: under 768px the bird perches above
 * the eyebrow, beside the flourish (PageHeader leaves room above it); from 768px it sits out beside the header
 * (1024px: higher, the bird beside the flourish and eyebrow, above a long title that spans the header),
 * left of the eyebrow and title.
 */
const CRUMBS_SPRIG = "-top-[17px] -left-[52px] sm:-top-[27px] sm:-left-[60px] md:top-1 md:-left-28 lg:-top-[9px] lg:-left-36";

/**
 * Branches beside a centred section heading (place inside the heading's own
 * `relative` box), always on its LEFT, growing in from the page's left side
 * (never mirrored: the bird arrives from the right and perches facing left).
 * From 1280px: a large spray in the side space, beside the title (below a
 * page's breadcrumb). Below that: a compact sprig at the heading's top-left
 * corner. `top`: "high" lifts both into a section's generous top padding (for
 * a heading with content close below it); "crumbs" keeps clear of a
 * breadcrumb above the heading's left side. `sprigClass` overrides the
 * sprig's placement.
 */
export function BesideHeading({ primary = true, top = "default", sprigClass }: { primary?: boolean; top?: "default" | "tight" | "high" | "crumbs"; sprigClass?: string }) {
  // "crumbs": a page header with a breadcrumb above its left side: the spray comes in lower, beside the title.
  const sprayTop = { default: "-top-7", tight: "-top-4", high: "-top-24", crumbs: "top-12" }[top];
  const sprigTop = { default: "-top-12 sm:-top-14", tight: "-top-9 sm:-top-10", high: "-top-[84px] sm:-top-[120px]", crumbs: CRUMBS_SPRIG }[top];
  return (
    <>
      <BotanicalBranch variant="spray" primary={primary} className={`hidden xl:block ${sprayTop} right-[calc(100%-8px)]`} />
      <BotanicalBranch variant="sprig" primary={primary} className={`xl:hidden ${sprigClass ?? (top === "crumbs" ? sprigTop : `${sprigTop} -left-3 sm:-left-2`)}`} />
    </>
  );
}

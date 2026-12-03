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
 * `mirror`: the branch grows from the right (the bird perches facing right).
 * `primary`: the page's main branch, where the still bird perches when the
 * journey cannot play (reduced motion, no JavaScript). Sizes follow the one
 * bird scale per screen size (hummingbird-scene.module.css). Never in admin.
 */
export function BotanicalBranch({ variant = "spray", mirror = false, primary = false, className = "" }: { variant?: BranchName; mirror?: boolean; primary?: boolean; className?: string }) {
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
      data-hb-mirror={mirror ? "" : undefined}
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
 * Branches beside a centred section heading (place inside the heading's own
 * `relative` box): from 1280px, a large spray in the side space, its outer end
 * holding the perch so the bird faces the heading; below that, a compact
 * sprig tucked into the space above the heading's top corner, clear of the
 * eyebrow and title. `side`: which side the spray grows on; `sprigSide`: the
 * sprig's (page headers keep it on the right, clear of the breadcrumb).
 * `top`: "high" lifts both into a section's generous top padding (for a
 * heading with content close below it).
 */
export function BesideHeading({
  side = "right",
  sprigSide = side,
  primary = true,
  top = "default",
  sprigBeside = false,
}: {
  side?: "left" | "right";
  sprigSide?: "left" | "right";
  primary?: boolean;
  top?: "default" | "tight" | "high";
  /** 1024–1279px: the sprig moves out beside the heading (clear of a wide eyebrow line above the title). */
  sprigBeside?: boolean;
}) {
  const sprayTop = { default: "-top-7", tight: "-top-4", high: "-top-24" }[top];
  const sprigTop = { default: "-top-12 sm:-top-14", tight: "-top-9 sm:-top-10", high: "-top-[84px] sm:-top-[120px]" }[top];
  const left = side === "left", sprigLeft = sprigSide === "left";
  return (
    <>
      {/* On the left (where a page's breadcrumb is): lower, beside the title, so the bird never comes near the breadcrumb. */}
      <BotanicalBranch variant="spray" mirror={left} primary={primary} className={`hidden xl:block ${left ? "top-12 right-[calc(100%-8px)]" : `${sprayTop} left-[calc(100%-36px)]`}`} />
      <BotanicalBranch variant="sprig" mirror={sprigLeft} primary={primary} className={`xl:hidden ${sprigTop} ${sprigLeft ? `-left-1 sm:left-0 ${sprigBeside ? "lg:-left-32" : ""}` : `-right-1 sm:right-0 ${sprigBeside ? "lg:-right-32" : ""}`}`} />
    </>
  );
}

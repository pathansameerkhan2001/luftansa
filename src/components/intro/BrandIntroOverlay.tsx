"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState, type AnimationEvent, type ReactNode } from "react";
import styles from "./brand-intro.module.css";
import { INTRO_ATTR, INTRO_BOOT_SCRIPT, INTRO_LAYERS, INTRO_MAX_MS, isHomePath, layerClipPath, type IntroLayerId } from "./intro-config";

export interface IntroImage {
  src: string;
  srcSet?: string;
  sizes?: string;
  width: number;
  height: number;
}

const CLIP: Record<IntroLayerId, string> = {
  botanical: layerClipPath(INTRO_LAYERS.botanical),
  bird: layerClipPath(INTRO_LAYERS.bird),
  wordmark: layerClipPath(INTRO_LAYERS.wordmark),
  subline: layerClipPath(INTRO_LAYERS.subline),
};

/**
 * Brand intro overlay (homepage only, once per session). The page underneath
 * loads and renders normally; the overlay only covers it for ~3.6s and goes
 * away at once on Skip or any key, click, touch or scroll. Decorative, so it
 * is hidden from assistive technology (the Skip button stays reachable).
 *
 * Every layer is the same original logo image (one download): see
 * intro-config.ts for how the layers are cut.
 */
export function BrandIntroOverlay({ image }: { image: IntroImage }) {
  const pathname = usePathname();
  const [phase, setPhase] = useState<"playing" | "leaving" | "done">("playing");

  const finish = useCallback(() => {
    document.documentElement.removeAttribute(INTRO_ATTR);
    setPhase("done");
  }, []);
  const leave = useCallback(() => setPhase((p) => (p === "playing" ? "leaving" : p)), []);

  useEffect(() => {
    // Not a fresh homepage visit in this session (or soft navigation): nothing to show.
    if (document.documentElement.getAttribute(INTRO_ATTR) !== "play") {
      setPhase("done");
      return;
    }
    const opts = { passive: true, capture: true } as const;
    const events = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    for (const e of events) window.addEventListener(e, leave, opts);
    const safety = window.setTimeout(finish, INTRO_MAX_MS);
    return () => {
      for (const e of events) window.removeEventListener(e, leave, opts);
      window.clearTimeout(safety);
    };
  }, [leave, finish]);

  // Not `pathname !== "/"`: Vercel's ISR re-render of the homepage reports "/index" (see isHomePath).
  if (!isHomePath(pathname)) return null;

  const onAnimationEnd = (e: AnimationEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && e.animationName.includes("rootOut")) finish();
  };

  const layer = (id: IntroLayerId, className = "", children?: ReactNode) => (
    <div className={`${styles.layer} ${className}`} style={{ clipPath: CLIP[id] }}>
      {/* Same src/srcset for every layer: the browser downloads the logo once. */}
      {/* eslint-disable-next-line @next/next/no-img-element -- props come from next/image getImageProps (custom loader) */}
      <img src={image.src} srcSet={image.srcSet} sizes={image.sizes} width={image.width} height={image.height} alt="" decoding="async" draggable={false} />
      {children}
    </div>
  );

  return (
    <>
      {/* Runs during HTML parsing, before anything below it is painted. */}
      <script dangerouslySetInnerHTML={{ __html: INTRO_BOOT_SCRIPT }} />
      {phase !== "done" ? (
        <div className={`${styles.root} ${phase === "leaving" ? styles.leaving : ""}`} onAnimationEnd={onAnimationEnd} data-brand-intro={phase}>
          <div aria-hidden="true">
            <div className={styles.glow} />
            <div className={styles.stage}>
              <div className={styles.exitScale}>
                <div className={styles.art}>
                  <div className={styles.reveal}>{layer("botanical", "", <div className={styles.curtain} />)}</div>
                  {layer("bird", styles.bird)}
                  {layer("wordmark", styles.wordmark)}
                  {layer("subline", styles.subline)}
                </div>
              </div>
            </div>
          </div>
          <button type="button" className={styles.skip} onClick={leave}>
            <span>Skip intro</span>
          </button>
        </div>
      ) : null}
    </>
  );
}

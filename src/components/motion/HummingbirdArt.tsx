"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { INTRO_LAYERS, LOGO_SOURCE, layerClipPath } from "@/components/intro/intro-config";
import styles from "./hummingbird.module.css";

export interface SignatureImage {
  src: string;
  srcSet?: string;
  sizes?: string;
}

/**
 * Display window onto the logo's artwork (source px): the hill, stems, flowers
 * and hummingbird with even margins; the wordmark is left out. The trails SVG
 * below is drawn in these window coordinates.
 */
const WINDOW = { x: 195, y: 200, width: 865, height: 785 } as const;

const pct = (n: number) => `${(n * 100).toFixed(4)}%`;
const ART_STYLE: CSSProperties = {
  width: pct(LOGO_SOURCE.width / WINDOW.width),
  height: pct(LOGO_SOURCE.height / WINDOW.height),
  left: pct(-WINDOW.x / WINDOW.width),
  top: pct(-WINDOW.y / WINDOW.height),
};
const CLIP = { botanical: layerClipPath(INTRO_LAYERS.botanical), bird: layerClipPath(INTRO_LAYERS.bird) };

/** Fine scent particles near the top of the plume (window coordinates). */
const PARTICLES = [
  [402, 238, 5],
  [436, 196, 4],
  [470, 162, 5.5],
  [505, 132, 3.5],
  [548, 118, 4.5],
] as const;

type State = "pending" | "armed" | "play" | "static";

/**
 * The Luftansa hummingbird as a brand moment (decorative; aria-hidden; never
 * receives pointer events). It animates the ORIGINAL logo artwork, cut into
 * the same layers as the brand intro (intro-config.ts): nothing is redrawn,
 * distorted or replaced, and with every layer at rest the composite is
 * exactly the logo. The orbit and scent trails are hairline strokes in the
 * spirit of the brand film. Plays once when it first comes into view; the
 * gentle hover and particles loop only while it is on screen.
 */
export function HummingbirdArt({ image, className = "" }: { image: SignatureImage; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<State>("pending");
  const [inView, setInView] = useState(true);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || typeof IntersectionObserver === "undefined") {
      setState("static");
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        setInView(entry.isIntersecting);
        setState((s) => (entry.isIntersecting ? "play" : s === "pending" ? "armed" : s));
      },
      { threshold: 0.3 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const img = (
    // eslint-disable-next-line @next/next/no-img-element -- props come from next/image getImageProps (custom loader); same file as the header logo
    <img src={image.src} srcSet={image.srcSet} sizes={image.sizes} alt="" width={LOGO_SOURCE.width} height={LOGO_SOURCE.height} loading="lazy" decoding="async" draggable={false} />
  );

  return (
    <div ref={ref} aria-hidden="true" className={`${styles.root} ${className}`} data-state={state} data-inview={inView ? "true" : "false"} data-hummingbird>
      <div className={styles.stage}>
        <div className={styles.art} style={ART_STYLE}>
          <div className={`${styles.layer} ${styles.botanical}`} style={{ clipPath: CLIP.botanical }}>
            {img}
            <div className={styles.curtain} />
          </div>
          <div className={`${styles.move} ${styles.birdIn}`}>
            <div className={`${styles.move} ${styles.birdHover}`}>
              <div className={styles.layer} style={{ clipPath: CLIP.bird }}>
                {img}
              </div>
            </div>
          </div>
        </div>
      </div>

      <svg className={styles.trails} viewBox={`0 0 ${WINDOW.width} ${WINDOW.height}`} preserveAspectRatio="none">
        <defs>
          <linearGradient id="hb-orbit-gradient" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#c6a76a" stopOpacity="0" />
            <stop offset="0.45" stopColor="#c6a76a" stopOpacity="0.75" />
            <stop offset="1" stopColor="#c6a76a" stopOpacity="0.15" />
          </linearGradient>
        </defs>
        {/* Soft orbit around the hill, open at the top-right where the bird feeds. */}
        <path className={styles.orbit} pathLength={1} vectorEffect="non-scaling-stroke" d="M 418 470 A 205 205 0 1 1 248 360" />
        {/* Scent trail from the flower, curling into a spiral (the film's swirl). */}
        <path
          className={styles.plume}
          pathLength={1}
          vectorEffect="non-scaling-stroke"
          d="M 384 262 C 398 196, 462 128, 552 114 C 640 100, 694 156, 668 206 C 646 246, 590 236, 592 196 C 594 168, 626 164, 634 184"
        />
        {PARTICLES.map(([cx, cy, r], i) => (
          <circle key={i} className={styles.particle} cx={cx} cy={cy} r={r} style={{ "--i": i } as CSSProperties} />
        ))}
      </svg>
    </div>
  );
}

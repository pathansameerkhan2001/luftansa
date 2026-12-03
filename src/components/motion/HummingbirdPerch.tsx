"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { boxStyle, BODY_PIVOT, WING_AXIS_DEG } from "./hummingbird-flight";
import { GHOSTS, pct, type WingRefs } from "./HummingbirdBird";
import {
  COMPOSITION,
  FEET,
  FOLD_TURN_DEG,
  NECK,
  PERCH_ART as A,
  PERCH_BIRD as BIRD,
  PERCH_DURATION,
  SHOULDER,
  perchFrames,
  startOffset,
  type PerchFrame,
} from "./hummingbird-perch";
import styles from "./hummingbird-scene.module.css";

type State = "idle" | "play" | "perched" | "static";

/** A point of the bird as a CSS transform origin within a box. */
const originIn = (p: readonly [number, number], b: { x: number; y: number; width: number; height: number }) =>
  `${pct((p[0] - b.x) / b.width)} ${pct((p[1] - b.y) / b.height)}`;

const BIRD_ORIGIN = originIn(BODY_PIVOT, BIRD);
const WING_ORIGIN = originIn(SHOULDER, A.flightWing);

/** Samples per second: the wings beat at up to 12 Hz, so they are sampled finely; the body and the rest more coarsely. */
const WING_RATE = 240;
const BODY_EVERY = 2; // 120 a second
const SLOW_EVERY = 4; // 60 a second

const f3 = (n: number) => n.toFixed(3);
/**
 * The wing about its hinge (orthographic turn, as wingTransform in hummingbird-flight.ts), after the fold
 * (a turn back along the body, narrowing). Always the same list of functions, so the browser interpolates
 * every keyframe pair argument by argument.
 */
const wingKeyframe = (turnDeg: number, fold: number) =>
  `rotate(${f3(FOLD_TURN_DEG * fold)}deg) scale(${f3(1 - 0.45 * fold)}) rotate(${WING_AXIS_DEG}deg) scaleY(${f3(Math.cos((turnDeg * Math.PI) / 180))}) rotate(${-WING_AXIS_DEG}deg)`;

/**
 * The site-wide hummingbird landing: the colour hummingbird flies in from the
 * right of the screen and lands on a flowering branch in the header, then
 * stays perched. Rendered once, in the header (every public page inherits
 * it); plays from the start on every page load, refresh and navigation (no
 * once-per-session flag). Choreography: hummingbird-perch.ts.
 *
 * The flight is sampled once, then played by the browser (Web Animations,
 * transform and opacity only), so it runs on the compositor: continuous and
 * smooth even while the page is busy loading or the device is slow. The
 * branch is server HTML and never moves; the bird is hidden until it is
 * placed beyond the screen's edge (no flash of a wrong position). It passes
 * behind the logo and the search field (BrandLogo.tsx). Reduced motion (or no
 * JavaScript): the bird and branch, still. Never on admin pages. Decorative:
 * hidden from assistive technology; takes no clicks.
 */
export function HummingbirdPerch({ className = "" }: { className?: string }) {
  const pathname = usePathname();
  const rootRef = useRef<HTMLDivElement>(null);
  const birdRef = useRef<HTMLDivElement>(null);
  const feetRef = useRef<HTMLSpanElement>(null);
  const foldRef = useRef<HTMLImageElement>(null);
  const wingRefs = useRef<WingRefs>([]);
  const [state, setState] = useState<State>("idle");
  const admin = pathname === "/admin" || pathname?.startsWith("/admin/");

  useEffect(() => {
    const root = rootRef.current;
    const bird = birdRef.current;
    const feet = feetRef.current;
    const fold = foldRef.current;
    const wings = wingRefs.current;
    if (admin || !root || !bird || !feet || !fold) return;

    let anims: Animation[] = [];
    const stop = () => {
      anims.forEach((a) => a.cancel());
      anims = [];
    };
    /** Perched (the drawing's own pose): feet down, wing folded, flight wing hidden. */
    const perch = (final: State) => {
      bird.style.transform = "none";
      feet.style.transform = "none";
      feet.style.opacity = "1";
      fold.style.opacity = "1";
      fold.style.transform = "none";
      wings.forEach((w) => {
        if (w) w.style.opacity = "0";
      });
      stop(); // after the final pose is set: no flash between the last keyframe and the still bird
      setState(final);
    };

    // Reduced motion: the still composition.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      perch("static");
      return;
    }

    // A fresh landing on every arrival: hide the bird until it is placed off screen.
    stop();
    setState("idle");
    let timer = 0;
    let started = false;
    let live = true;

    const play = () => {
      if (started) return;
      started = true;
      if (typeof bird.animate !== "function") return perch("perched"); // no Web Animations: the bird simply perched
      const r = root.getBoundingClientRect();
      const frames = perchFrames(startOffset(document.documentElement.clientWidth, r.left, r.width), r.width / COMPOSITION.width, WING_RATE, GHOSTS.map((g) => g.lagS));
      const keyframes = (every: number, k: (p: PerchFrame) => Keyframe) =>
        frames.filter((_, i) => i % every === 0 || i === frames.length - 1).map((p) => ({ offset: p.t / PERCH_DURATION, ...k(p) }));
      const timing: KeyframeAnimationOptions = { duration: PERCH_DURATION * 1000, easing: "linear", fill: "both" };
      // Created together, so they share one start time; `fill` places the bird beyond the edge before it is shown.
      anims = [
        bird.animate(keyframes(BODY_EVERY, (p) => ({ transform: `translate3d(${p.x.toFixed(2)}px, ${p.y.toFixed(2)}px, 0) rotate(${f3(p.rot)}deg)` })), timing),
        feet.animate(keyframes(SLOW_EVERY, (p) => ({ transform: `scaleY(${f3(p.feet)})`, opacity: f3(Math.min(1, p.feet * 1.6)) })), timing),
        fold.animate(keyframes(SLOW_EVERY, (p) => ({ transform: `scale(${f3(0.9 + 0.1 * p.fold)})`, opacity: f3(p.fold) })), timing),
      ];
      wings.forEach((w, i) => {
        if (!w) return;
        anims.push(
          i === 0
            ? w.animate(keyframes(1, (p) => ({ transform: wingKeyframe(p.wing, p.fold), opacity: f3(1 - p.fold) })), timing)
            : w.animate(keyframes(1, (p) => ({ transform: wingKeyframe(p.ghosts[i - 1], 0), opacity: p.blur ? String(GHOSTS[i - 1].opacity) : "0" })), timing),
        );
      });
      setState("play");
      anims[0].finished.then(
        () => live && perch("perched"),
        () => {}, // cancelled: a new page started its own landing
      );
    };

    // Starts once the branch is on screen (and, on the homepage, once the logo intro has gone).
    let io: IntersectionObserver | null = null;
    const arm = () => {
      io = new IntersectionObserver(
        ([entry]) => {
          window.clearTimeout(timer);
          if (!started && entry.isIntersecting && entry.intersectionRatio >= 0.5) timer = window.setTimeout(play, 350);
        },
        { threshold: [0, 0.5] },
      );
      io.observe(root);
    };
    const html = document.documentElement;
    let mo: MutationObserver | null = null;
    if (html.getAttribute("data-intro") === "play") {
      mo = new MutationObserver(() => {
        if (html.getAttribute("data-intro") !== "play") {
          mo?.disconnect();
          mo = null;
          arm();
        }
      });
      mo.observe(html, { attributes: true, attributeFilter: ["data-intro"] });
    } else arm();

    return () => {
      live = false;
      mo?.disconnect();
      io?.disconnect();
      window.clearTimeout(timer);
      stop(); // no stale or duplicate animations
    };
    // Every page (client-side navigation included) starts the landing again.
  }, [pathname, admin]);

  if (admin) return null;

  const setWing = (i: number) => (el: HTMLElement | null) => {
    wingRefs.current[i] = el;
  };
  const img = (layer: { src: string }, style: CSSProperties, ref?: (el: HTMLImageElement | null) => void, extra = "") => (
    // eslint-disable-next-line @next/next/no-img-element -- static artwork layer from public/ (vector; no loader needed)
    <img ref={ref} src={layer.src} alt="" draggable={false} decoding="async" className={`${styles.part} ${extra}`} style={style} />
  );
  const inBird = (layer: (typeof A)[keyof typeof A]) => boxStyle(layer, BIRD);

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      className={`${styles.perch} ${className}`}
      style={{ aspectRatio: `${COMPOSITION.width} / ${COMPOSITION.height}` }}
      data-hummingbird-perch
      data-state={state}
    >
      {img(A.branch, { left: 0, top: 0, width: "100%", height: "100%" })}
      <div ref={birdRef} className={styles.perchBird} style={{ ...boxStyle(BIRD, COMPOSITION), transformOrigin: BIRD_ORIGIN }}>
        {/* The raised wing beats behind the body (with faint trailing copies for the blur of a fast beat). */}
        {GHOSTS.map((_, i) => <span key={i}>{img(A.flightWing, { ...inBird(A.flightWing), transformOrigin: WING_ORIGIN, opacity: 0 }, setWing(i + 1), styles.flightWing)}</span>)}
        {img(A.flightWing, { ...inBird(A.flightWing), transformOrigin: WING_ORIGIN }, setWing(0), styles.flightWing)}
        <span ref={feetRef} className={styles.perchFeet} style={{ ...inBird(A.feet), transformOrigin: "50% 0%" }}>
          {img(A.feet, { left: 0, top: 0, width: "100%", height: "100%" })}
        </span>
        {/* Breathing: everything above the feet, about the feet. */}
        <span className={styles.perchUpper} style={{ transformOrigin: originIn(FEET, BIRD) }}>
          {img(A.body, inBird(A.body))}
          <span className={styles.perchHead} style={{ ...inBird(A.head), transformOrigin: originIn(NECK, A.head) }}>
            {img(A.head, { left: 0, top: 0, width: "100%", height: "100%" })}
          </span>
          <span className={styles.perchFold} style={{ ...inBird(A.fold), transformOrigin: originIn(SHOULDER, A.fold) }}>
            {img(
              A.fold,
              { left: 0, top: 0, width: "100%", height: "100%", transformOrigin: originIn(SHOULDER, A.fold) },
              (el) => {
                foldRef.current = el;
              },
              styles.perchFoldWing,
            )}
          </span>
        </span>
      </div>
    </div>
  );
}

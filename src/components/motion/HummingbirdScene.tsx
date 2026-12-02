"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { BODY_PIVOT, DURATION, REPLAY_FROM, VIEWS, boxStyle, sampleFlight, wingTransform, wingTurn, type View } from "./hummingbird-flight";
import { HUMMINGBIRD_LAYERS as L, WING_PIVOT } from "./hummingbird-layers.generated";
import styles from "./hummingbird-scene.module.css";

type State = "pending" | "armed" | "play" | "done" | "static";

/** The bird's own box: body ∪ wing (source px). */
const BIRD = (() => {
  const x = Math.min(L.body.x, L.wing.x), y = Math.min(L.body.y, L.wing.y);
  return { x, y, width: Math.max(L.body.x + L.body.width, L.wing.x + L.wing.width) - x, height: Math.max(L.body.y + L.body.height, L.wing.y + L.wing.height) - y };
})();
const pct = (n: number) => `${(n * 100).toFixed(4)}%`;
const BIRD_ORIGIN = `${pct((BODY_PIVOT[0] - BIRD.x) / BIRD.width)} ${pct((BODY_PIVOT[1] - BIRD.y) / BIRD.height)}`;
const WING_ORIGIN = `${pct((WING_PIVOT[0] - L.wing.x) / L.wing.width)} ${pct((WING_PIVOT[1] - L.wing.y) / L.wing.height)}`;
/** Faint trailing copies of the wing (a few ms behind) read as the blur of a fast beat. */
const GHOSTS = [
  { lagS: 0.012, opacity: 0.32 },
  { lagS: 0.024, opacity: 0.14 },
];

/**
 * The Luftansa hummingbird, flying (decorative: aria-hidden, no pointer
 * events, its box reserved by aspect-ratio so nothing shifts).
 *
 * Drawn from the official logo, cut into three layers (scene, body, wing; see
 * scripts/build-hummingbird-layers.mjs); choreography in hummingbird-flight.ts.
 * One requestAnimationFrame loop moves three elements by transform only; it
 * runs while the scene is on screen, stops when the flight ends, and replays
 * from the feeding pose when the visitor comes back to it later. Reduced
 * motion (or no JavaScript) shows the composed logo, still.
 */
export function HummingbirdScene({
  view = "frame",
  className = "",
  fadeEdges = false,
  paper = "var(--brand-ivory)",
}: {
  view?: keyof typeof VIEWS;
  className?: string;
  fadeEdges?: boolean;
  /** The background colour behind the bird: its body and wing are filled with it, so they hide what they pass in front of. */
  paper?: string;
}) {
  const v: View = VIEWS[view];
  const rootRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HTMLImageElement>(null);
  const birdRef = useRef<HTMLDivElement>(null);
  const wingRefs = useRef<(HTMLElement | null)[]>([]);
  const [state, setState] = useState<State>("pending");

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || typeof IntersectionObserver === "undefined") {
      setState("static");
      return;
    }

    let t = 0;
    let phase = 0; // wing-beat phase (radians), integrated so the beat can speed up and slow down smoothly
    let bobPhase = 0;
    let raf = 0;
    let last = 0;
    let finished = false;
    let leftSinceFinish = false;
    const history: { at: number; phase: number; depth: number }[] = [];

    const paint = () => {
      const f = sampleFlight(t, bobPhase);
      const scene = sceneRef.current, bird = birdRef.current;
      if (scene) scene.style.setProperty("--reveal", f.reveal.toFixed(4));
      if (bird) {
        bird.style.transform =
          f.dx === 0 && f.dy === 0 && f.rot === 0 ? "none" : `translate(${pct(f.dx / BIRD.width)}, ${pct(f.dy / BIRD.height)}) rotate(${f.rot.toFixed(3)}deg)`;
      }
      history.push({ at: t, phase, depth: f.depth });
      while (history.length > 8) history.shift();
      wingRefs.current.forEach((wing, i) => {
        if (!wing) return;
        if (i === 0) {
          wing.style.transform = wingTransform(wingTurn(phase, f.depth));
          return;
        }
        const g = GHOSTS[i - 1];
        // The ghost shows where the wing was g.lagS ago (phase rewound at the current beat).
        const turn = wingTurn(phase - 2 * Math.PI * f.beat * g.lagS, f.depth);
        wing.style.transform = wingTransform(turn);
        wing.style.opacity = f.depth > 0.05 && f.beat > 4 ? String(g.opacity * f.depth) : "0";
      });
      return f;
    };

    const frame = (now: number) => {
      const dt = last ? Math.min((now - last) / 1000, 0.1) : 0; // a hidden tab or a long stall never makes the bird jump
      last = now;
      t += dt;
      const f = sampleFlight(t, bobPhase);
      phase += 2 * Math.PI * f.beat * dt;
      bobPhase += 2 * Math.PI * 1.6 * dt;
      if (t >= DURATION) {
        t = DURATION;
        // Rest exactly in the logo's pose.
        if (birdRef.current) birdRef.current.style.transform = "none";
        wingRefs.current.forEach((w, i) => {
          if (!w) return;
          w.style.transform = "none";
          if (i > 0) w.style.opacity = "0";
        });
        sceneRef.current?.style.setProperty("--reveal", "1");
        finished = true;
        raf = 0;
        setState("done");
        return;
      }
      paint();
      raf = requestAnimationFrame(frame);
    };

    const start = () => {
      if (raf) return;
      last = 0;
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    };

    // Hydrated after the no-JavaScript fallback already showed the still logo (a slow device): pick the
    // flight up from the feeding pose, which is that same picture, instead of emptying the scene.
    const fallbackShown = sceneRef.current?.getAnimations().some((a) => a instanceof CSSAnimation && a.animationName.includes("fallbackIn") && Number(a.currentTime) > 2400);
    if (fallbackShown) t = REPLAY_FROM;
    paint(); // first frame: flowers ungrown and the bird beyond the frame (or, picked up late, the bird feeding)
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && entry.intersectionRatio >= 0.35) {
          if (finished) {
            if (!leftSinceFinish) return;
            // Seen again later: replay from the feeding pose (no jump from the logo).
            finished = false;
            leftSinceFinish = false;
            t = REPLAY_FROM;
            setState("play");
            paint();
          } else setState("play");
          start();
        } else {
          stop();
          if (finished && entry.intersectionRatio === 0) leftSinceFinish = true;
          setState((s) => (s === "pending" ? "armed" : s));
        }
      },
      { threshold: [0, 0.35] },
    );
    io.observe(root);
    return () => {
      io.disconnect();
      stop();
    };
  }, []);

  const setWing = (i: number) => (el: HTMLElement | null) => {
    wingRefs.current[i] = el;
  };
  /** A paper silhouette (the area inside an outline), so the part hides what is behind it. */
  const fill = (box: { src: string; x: number; y: number; width: number; height: number }, within: typeof BIRD) => (
    <span className={styles.fill} style={{ ...boxStyle(box, within), maskImage: `url(${box.src})`, WebkitMaskImage: `url(${box.src})` }} />
  );
  // Faint trailing copies of the wing (outline only) read as the blur of a fast beat.
  const ghost = (i: number) => (
    // eslint-disable-next-line @next/next/no-img-element -- static line-art layer from public/ (already sized; no loader needed)
    <img key={i} ref={setWing(i)} src={L.wing.src} alt="" draggable={false} decoding="async" className={styles.ghost} style={{ ...boxStyle(L.wing, BIRD), transformOrigin: WING_ORIGIN }} />
  );

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      className={`${styles.root} ${fadeEdges ? styles.fadeEdges : ""} ${className}`}
      style={{ aspectRatio: `${v.width} / ${v.height}`, "--hb-paper": paper } as CSSProperties}
      data-state={state}
      data-hummingbird={view}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- static line-art layer from public/ */}
      <img ref={sceneRef} src={L.scene.src} alt="" draggable={false} decoding="async" className={styles.scene} style={boxStyle(L.scene, v)} />
      <div ref={birdRef} className={styles.bird} style={{ ...boxStyle(BIRD, v), transformOrigin: BIRD_ORIGIN }}>
        {fill(L.bodyFill, BIRD)}
        {/* eslint-disable-next-line @next/next/no-img-element -- static line-art layer from public/ */}
        <img src={L.body.src} alt="" draggable={false} decoding="async" className={styles.part} style={boxStyle(L.body, BIRD)} />
        {GHOSTS.map((_, i) => ghost(i + 1))}
        {/* The wing and its paper move as one. */}
        <span ref={setWing(0)} className={styles.wing} style={{ ...boxStyle(L.wing, BIRD), transformOrigin: WING_ORIGIN }}>
          {fill(L.wingFill, L.wing)}
          {/* eslint-disable-next-line @next/next/no-img-element -- static line-art layer from public/ */}
          <img src={L.wing.src} alt="" draggable={false} decoding="async" className={styles.part} style={{ left: 0, top: 0, width: "100%", height: "100%" }} />
        </span>
      </div>
    </div>
  );
}

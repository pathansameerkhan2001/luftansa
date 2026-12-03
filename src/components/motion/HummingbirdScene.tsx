"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { BirdParts, paintWings, pct, restWings } from "./HummingbirdBird";
import { BIRD_ART, artGeometry, type ArtName } from "./hummingbird-art";
import { DURATION, REPLAY_FROM, VIEWS, boxStyle, sampleFlight, type View } from "./hummingbird-flight";
import { HUMMINGBIRD_LAYERS as L } from "./hummingbird-layers.generated";
import styles from "./hummingbird-scene.module.css";

type State = "pending" | "armed" | "play" | "done" | "static";

/**
 * The Luftansa hummingbird, flying (decorative: aria-hidden, no pointer
 * events, its box reserved by aspect-ratio so nothing shifts).
 *
 * Drawn from the official logo, cut into three layers (scene, body, wing; see
 * scripts/build-hummingbird-layers.mjs); the bird is the shared HummingbirdBird
 * (its wing beat is shared with the site-wide journey, HummingbirdJourney.tsx); choreography in
 * hummingbird-flight.ts.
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
  art = "ink",
}: {
  view?: keyof typeof VIEWS;
  className?: string;
  fadeEdges?: boolean;
  /** The background colour behind the bird: its body and wing are filled with it, so they hide what they pass in front of. */
  paper?: string;
  /** The bird's drawing: the logo's line art, or the full-colour Luftansa hummingbird (same pose, same flight). */
  art?: ArtName;
}) {
  const v: View = VIEWS[view];
  const BIRD = BIRD_ART[art].bird;
  const BIRD_ORIGIN = artGeometry(BIRD_ART[art]).birdOrigin;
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
      paintWings(wingRefs.current, phase, f.beat, f.depth);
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
        restWings(wingRefs.current);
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
  }, [BIRD]);

  const setWing = (i: number) => (el: HTMLElement | null) => {
    wingRefs.current[i] = el;
  };

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      className={`${styles.root} ${fadeEdges ? styles.fadeEdges : ""} ${className}`}
      style={{ aspectRatio: `${v.width} / ${v.height}`, "--hb-paper": paper } as CSSProperties}
      data-state={state}
      data-hummingbird={view}
      data-art={art}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- static line-art layer from public/ */}
      <img ref={sceneRef} src={L.scene.src} alt="" draggable={false} decoding="async" className={styles.scene} style={boxStyle(L.scene, v)} />
      <div ref={birdRef} className={styles.bird} style={{ ...boxStyle(BIRD, v), transformOrigin: BIRD_ORIGIN }}>
        <BirdParts setWing={setWing} art={art} />
      </div>
    </div>
  );
}

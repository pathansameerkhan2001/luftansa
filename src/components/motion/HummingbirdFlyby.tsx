"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { BEAK, BIRD, BIRD_ORIGIN, BirdParts, paintWings, type WingRefs } from "./HummingbirdBird";
import { sampleTimeline } from "./hummingbird-flight";
import { FLYBYS, birdWidthFor, flybyDuration, resolvePoint, type FlybyName, type Rect } from "./hummingbird-flybys";
import styles from "./hummingbird-scene.module.css";

type State = "idle" | "play" | "done";

const SESSION_KEY = (place: string) => `luftansa_hummingbird_${place}`;

/**
 * The signature hummingbird flying by a place on the page (decorative:
 * aria-hidden, never takes a click, takes no space: it is drawn in a fixed,
 * clipped layer over the page, so nothing shifts).
 *
 * `place` names the page elements it uses: the TARGET it visits,
 * [data-hummingbird-target=place], and the FRAME it is drawn in and clipped
 * to, [data-hummingbird-frame=place] (default: the target's <main>). The
 * choreography (`flight`) is in hummingbird-flybys.ts, sampled by the same
 * engine and drawn with the same bird as the Our Story scene.
 *
 * It flies once, when the target is first on screen (once per browser session
 * with `oncePerSession`), never restarts on scroll, waits for the homepage
 * intro, and stops if the visitor scrolls it out of view. Reduced motion (or
 * no JavaScript): nothing is shown.
 */
export function HummingbirdFlyby({
  place,
  flight,
  tone = "ink",
  paper = "var(--brand-cream)",
  minWidth = 0,
  oncePerSession = false,
}: {
  place: string;
  flight: FlybyName;
  /** ink: the logo's black line art (on ivory and cream); light: white line art (over photographs). */
  tone?: "ink" | "light";
  /** Background colour behind the bird (ink tone): its body and wing are filled with it. */
  paper?: string;
  /** Viewports narrower than this (px) show no fly-by. */
  minWidth?: number;
  oncePerSession?: boolean;
}) {
  const layerRef = useRef<HTMLDivElement>(null);
  const birdRef = useRef<HTMLDivElement>(null);
  const wingRefs = useRef<WingRefs>([]);
  const [state, setState] = useState<State>("idle");

  useEffect(() => {
    const layer = layerRef.current;
    const bird = birdRef.current;
    const target = document.querySelector<HTMLElement>(`[data-hummingbird-target="${place}"]`);
    if (!layer || !bird || !target) return;
    const frame = document.querySelector<HTMLElement>(`[data-hummingbird-frame="${place}"]`) ?? target.closest("main");
    if (!frame) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || typeof IntersectionObserver === "undefined") return;
    if (window.innerWidth < minWidth) return;
    if (oncePerSession) {
      try {
        if (sessionStorage.getItem(SESSION_KEY(place))) return;
      } catch {
        // Storage unavailable: fly once per page view instead.
      }
    }

    const f = FLYBYS[flight];
    const duration = flybyDuration(f);
    let t = 0;
    let phase = 0;
    let bobPhase = 0;
    let raf = 0;
    let last = 0;
    let timer = 0;
    let started = false;
    let ended = false;

    const finish = () => {
      ended = true;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      setState("done");
    };

    const paint = () => {
      const fr: Rect = frame.getBoundingClientRect();
      const tr: Rect = target.getBoundingClientRect();
      const vw = layer.clientWidth, vh = layer.clientHeight;
      const bw = birdWidthFor(f, vw);
      const bh = (bw * BIRD.height) / BIRD.width;
      if (tr.top + tr.height < 0 || tr.top > vh) {
        // Scrolled away mid-flight: the bird has gone; it does not come back on the next scroll.
        finish();
        return;
      }
      const m = sampleTimeline(f.timeline, t, bobPhase, (p) => resolvePoint(p, fr, tr, bw));
      bird.style.width = `${bw.toFixed(2)}px`;
      bird.style.transform = `translate3d(${(m.x - BEAK.x * bw).toFixed(2)}px, ${(m.y - BEAK.y * bh).toFixed(2)}px, 0) rotate(${m.rot.toFixed(3)}deg)`;
      // Drawn only inside its frame (never over the site header or the next section).
      const top = Math.max(0, fr.top), left = Math.max(0, fr.left);
      const right = Math.max(0, vw - (fr.left + fr.width)), bottom = Math.max(0, vh - (fr.top + fr.height));
      layer.style.clipPath = `inset(${top.toFixed(1)}px ${right.toFixed(1)}px ${bottom.toFixed(1)}px ${left.toFixed(1)}px)`;
      paintWings(wingRefs.current, phase, m.beat, m.depth);
    };

    const frameStep = (now: number) => {
      const dt = last ? Math.min((now - last) / 1000, 0.1) : 0; // a stall never makes the bird jump
      last = now;
      t += dt;
      const m = sampleTimeline(f.timeline, t, bobPhase, () => [0, 0]);
      phase += 2 * Math.PI * m.beat * dt;
      bobPhase += 2 * Math.PI * 1.6 * dt;
      if (t >= duration) return finish();
      paint();
      if (!ended) raf = requestAnimationFrame(frameStep);
    };

    const play = () => {
      if (started || ended) return;
      started = true;
      if (oncePerSession) {
        try {
          sessionStorage.setItem(SESSION_KEY(place), "1");
        } catch {}
      }
      paint();
      if (ended) return;
      setState("play");
      raf = requestAnimationFrame(frameStep);
    };

    let io: IntersectionObserver | null = null;
    const arm = () => {
      io = new IntersectionObserver(
        ([entry]) => {
          if (started || ended) return;
          const r = entry.boundingClientRect;
          const visible = entry.isIntersecting && r.width > 0 && r.height > 0 && entry.intersectionRatio >= f.startRatio - 0.001;
          window.clearTimeout(timer);
          if (visible) timer = window.setTimeout(play, f.delayMs);
        },
        // Starts when the target is well on screen (not at the very bottom edge).
        { threshold: [0, f.startRatio], rootMargin: "0px 0px -18% 0px" },
      );
      io.observe(target);
    };

    // The homepage intro covers the page first: start watching once it has gone.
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
      mo?.disconnect();
      io?.disconnect();
      window.clearTimeout(timer);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [place, flight, minWidth, oncePerSession]);

  const setWing = (i: number) => (el: HTMLElement | null) => {
    wingRefs.current[i] = el;
  };

  return (
    <div
      ref={layerRef}
      aria-hidden="true"
      className={`${styles.flyby} ${tone === "light" ? styles.light : ""}`}
      style={{ "--hb-paper": paper } as CSSProperties}
      data-state={state}
      data-hummingbird-flyby={place}
    >
      <div ref={birdRef} className={styles.flyBird} style={{ aspectRatio: `${BIRD.width} / ${BIRD.height}`, transformOrigin: BIRD_ORIGIN }}>
        <BirdParts setWing={setWing} />
      </div>
    </div>
  );
}

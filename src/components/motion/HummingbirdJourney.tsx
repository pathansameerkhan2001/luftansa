"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { boxStyle, WING_AXIS_DEG } from "./hummingbird-flight";
import { GHOSTS, pct, type WingRefs } from "./HummingbirdBird";
import {
  BIRD,
  BIRD_PARTS as A,
  BODY_PIVOT,
  FEET,
  FOLD_TURN_DEG,
  NECK,
  SHOULDER,
  beakAt,
  entryPose,
  exitPose,
  feedPose,
  isPrivatePath,
  legFrames,
  legOverlap,
  perchPose,
  planLeg,
  scaleFor,
  type BranchName,
  type LegEnd,
  type LegFrame,
  type LegPlan,
  type Pose,
  type Rect,
} from "./hummingbird-journey";
import styles from "./hummingbird-scene.module.css";

type State = "idle" | "fly" | "perched" | "visit";

const originIn = (p: readonly [number, number], b: { x: number; y: number; width: number; height: number }) =>
  `${pct((p[0] - b.x) / b.width)} ${pct((p[1] - b.y) / b.height)}`;
const BIRD_ORIGIN = originIn(BODY_PIVOT, BIRD);
const WING_ORIGIN = originIn(SHOULDER, A.flightWing);

/** What the bird keeps clear of: headings, prices and card text, controls, forms, the purchase panel. */
const PROTECTED = "h1, h2, h3, button, input, select, textarea, form, nav, [role='radiogroup'], [data-hb-avoid]";
/** Text-like elements are measured by their content (a breadcrumb or heading box spans the row; its words do not). */
const TEXTUAL = "nav, h1, h2, h3";
/** Air (px) the bird keeps around protected content. */
const CLEARANCE = 10;
/** Curves it may take between two places: straight, bent either way, dipped, arched a little or a lot. */
const BULGES = [-0.45, -0.3, -0.15, 0, 0.15, 0.3, 0.45];
const LIFTS = [-0.06, 0.06, 0.16, 0.3];
const WING_RATE = 240;
const f3 = (n: number) => n.toFixed(3);
const wingKeyframe = (turnDeg: number, fold: number) =>
  `rotate(${f3(FOLD_TURN_DEG * fold)}deg) scale(${f3(1 - 0.45 * fold)}) rotate(${WING_AXIS_DEG}deg) scaleY(${f3(Math.cos((turnDeg * Math.PI) / 180))}) rotate(${-WING_AXIS_DEG}deg)`;

/**
 * The site-wide hummingbird journey: ONE colour hummingbird, over the content
 * of every public page (rendered once, in the root layout). It arrives from
 * the right, feeds at a blossom of the first flowering branch in view
 * (BotanicalBranch.tsx, placed by the pages in their own open space), hops onto
 * its twig and perches; as the visitor scrolls and another branch comes into
 * view, it flies there; now and then it visits a flower point (beside a
 * product photograph) and comes back. It starts again on every page.
 *
 * Each flight is planned once (hummingbird-journey.ts), picking the curve that
 * keeps clearest of headings, prices, controls and forms, then played by the
 * browser on the compositor (Web Animations, transform and opacity only):
 * smooth even while the page is busy. Clipped to the content (never over the
 * header or footer, never widening the page); takes no clicks; hidden from
 * assistive technology. Reduced motion or no JavaScript: no flight; the page's
 * main branch shows the still bird. Never in admin or the customer account.
 */
export function HummingbirdJourney() {
  const pathname = usePathname();
  const layerRef = useRef<HTMLDivElement>(null);
  const birdRef = useRef<HTMLDivElement>(null);
  const faceRef = useRef<HTMLDivElement>(null);
  const feetRef = useRef<HTMLSpanElement>(null);
  const foldRef = useRef<HTMLImageElement>(null);
  const wingRefs = useRef<WingRefs>([]);
  const [state, setState] = useState<State>("idle");
  const admin = isPrivatePath(pathname);

  useEffect(() => {
    const layer = layerRef.current, bird = birdRef.current, face = faceRef.current, feet = feetRef.current, fold = foldRef.current;
    const wings = wingRefs.current;
    if (admin || !layer || !bird || !face || !feet || !fold || typeof bird.animate !== "function") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return; // the still bird on the main branch (CSS)

    let disposed = false;
    let anims: Animation[] = [];
    let pose: (Pose & { perched: boolean }) | null = null;
    let current: Element | null = null;
    let busy = false;
    const timers = new Set<number>();
    const ratio = new Map<Element, number>();
    const later = (fn: () => void, ms: number) => {
      const id = window.setTimeout(() => {
        timers.delete(id);
        if (!disposed) fn();
      }, ms);
      timers.add(id);
    };
    const stop = () => {
      anims.forEach((a) => a.cancel());
      anims = [];
    };

    const pick = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];
    const layerBox = () => layer.getBoundingClientRect();
    const rel = (r: DOMRect, L: DOMRect): Rect => ({ left: r.left - L.left, top: r.top - L.top, width: r.width, height: r.height });
    const branches = () => [...document.querySelectorAll<HTMLElement>("#main-content [data-hb-branch]")].filter((el) => el.offsetParent !== null);
    const visits = () => [...document.querySelectorAll<HTMLElement>("#main-content [data-hb-visit]")].filter((el) => el.offsetParent !== null);
    /** A text element's words only (the union of its text runs): a breadcrumb list or heading box spans the row. */
    const contentBox = (el: HTMLElement): DOMRect | DOMRectReadOnly => {
      if (el.matches(TEXTUAL)) {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        const range = document.createRange();
        let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          if (!n.textContent?.trim()) continue;
          range.selectNodeContents(n);
          for (const q of range.getClientRects()) {
            if (!q.width || !q.height) continue;
            [l, t, r, b] = [Math.min(l, q.left), Math.min(t, q.top), Math.max(r, q.right), Math.max(b, q.bottom)];
          }
        }
        if (r > l && b > t) return new DOMRect(l, t, r - l, b - t);
      }
      return el.getBoundingClientRect();
    };
    /** A button that IS a photograph (covering it, e.g. "open full-screen view"): the bird may pass over the photo. */
    const isPhotoSurface = (el: HTMLElement) => {
      const photo = el.closest<HTMLElement>("[data-hb-visit]");
      if (!photo) return false;
      const a = el.getBoundingClientRect(), b = photo.getBoundingClientRect();
      return a.width * a.height >= 0.5 * b.width * b.height;
    };
    const protectedRects = (L: DOMRect) =>
      [...document.querySelectorAll<HTMLElement>(`#main-content :is(${PROTECTED})`)]
        .filter((el) => !el.closest("[aria-hidden='true']") && !el.closest(".sr-only") && !isPhotoSurface(el))
        .map((el) => {
          const r = rel(contentBox(el), L);
          // In a sliding carousel, titles and prices move sideways after the flight is planned: keep clear of their whole row.
          const track = el.closest<HTMLElement>("[data-carousel]");
          if (!track || r.width === 0) return r;
          // (Clipped to the page: a carousel strip runs past the screen edge, where the bird may still dart off.)
          const t = rel(track.getBoundingClientRect(), L);
          const left = Math.max(0, t.left), right = Math.min(L.width, t.left + t.width);
          return { left, top: r.top, width: Math.max(0, right - left), height: r.height };
        })
        .filter((r) => r.width > 0 && r.height > 0)
        .map((r) => ({ left: r.left - CLEARANCE, top: r.top - CLEARANCE, width: r.width + 2 * CLEARANCE, height: r.height + 2 * CLEARANCE }));

    /** Journey events (for analytics or verification): depart, visit (hovering by a photograph), perch. */
    const label = (el: Element) => {
      const product = el.closest("[data-listing-product]")?.getAttribute("data-listing-product") ?? el.closest("[data-hb-product]")?.getAttribute("data-hb-product");
      if (el.hasAttribute("data-hb-branch")) return `branch:${(el as HTMLElement).dataset.hbBranch}@${Math.round(el.getBoundingClientRect().top + window.scrollY)}${product ? `:${product}` : ""}`;
      return `photo:${product ?? "unknown"}`;
    };
    const emit = (type: "depart" | "visit" | "perch", el: Element, extra: Record<string, unknown> = {}) =>
      window.dispatchEvent(new CustomEvent("hummingbird:journey", { detail: { type, target: label(el), path: window.location.pathname, ...extra } }));

    const branchEnd = (el: HTMLElement, L: DOMRect, scale: number): LegEnd => {
      const name = el.dataset.hbBranch as BranchName;
      const mirrored = el.hasAttribute("data-hb-mirror");
      const r = rel(el.getBoundingClientRect(), L);
      return { kind: "perch", pose: perchPose(name, r, mirrored, scale), feed: feedPose(name, r, mirrored, scale) };
    };
    const visitEnd = (el: HTMLElement, L: DOMRect, scale: number): LegEnd => {
      const r = rel(el.getBoundingClientRect(), L);
      // Inside the photograph's top-right corner (below a zoom button there), facing right, its body over the image.
      return { kind: "visit", pose: beakAt([r.left + r.width * 0.93, r.top + Math.max(r.height * 0.2, 76)], scale, -1) };
    };

    /** Holds the bird still in a pose (perched: feet down, wings folded; hovering: wings open). */
    const hold = (p: Pose, perched: boolean) => {
      bird.style.transform = `translate3d(${p.x.toFixed(2)}px, ${p.y.toFixed(2)}px, 0)`;
      bird.style.width = `${(BIRD.width * scaleFor(window.innerWidth)).toFixed(2)}px`;
      face.style.transform = p.face === 1 ? "none" : "scaleX(-1)";
      feet.style.transform = perched ? "none" : "scaleY(0)";
      feet.style.opacity = perched ? "1" : "0";
      fold.style.opacity = perched ? "1" : "0";
      wings.forEach((w, i) => {
        if (w) w.style.opacity = perched || i > 0 ? "0" : "1";
      });
    };

    /** Of every curve between two places, one that keeps clear of protected content (at random: no two flights alike), else the least near. */
    const bestPlan = (from: Pose & { perched: boolean }, to: LegEnd, scale: number, avoid: Rect[]) => {
      const scored = BULGES.flatMap((bulge) => LIFTS.map((lift) => planLeg({ from, to, scale, bulge, lift }))).map((plan) => ({ plan, overlap: legOverlap(plan, scale, avoid) }));
      const clear = scored.filter((x) => x.overlap === 0);
      return clear.length ? { plan: pick(clear).plan, overlap: 0 } : scored.reduce((a, b) => (b.overlap < a.overlap ? b : a));
    };

    /**
     * Flies to `to`, never across breadcrumbs, headings, prices, buttons or forms: on a clear curve if there is
     * one; if not (a row of product cards in the way), it darts off past the nearer page edge and comes back in
     * beside its target; arriving on a page, it comes in from whichever edge gives a clear way.
     */
    const fly = (to: LegEnd, done: () => void) => {
      const L = layerBox();
      const scale = scaleFor(window.innerWidth);
      const avoid = protectedRects(L);
      const entry = (side: "left" | "right") => entryPose(L.width, to.pose.y, scale, side);
      const sides: ("left" | "right")[] = (pose ? pose.x + (BIRD.width * scale) / 2 : L.width) > L.width / 2 ? ["right", "left"] : ["left", "right"];
      if (!pose) {
        const options = sides.map((side) => ({ side, ...bestPlan(entry(side), to, scale, avoid) }));
        const ok = options.find((o) => o.overlap === 0) ?? options[0];
        play(ok.plan, to, done);
        return;
      }
      const direct = bestPlan(pose, to, scale, avoid);
      if (direct.overlap > 0) {
        for (const side of sides) {
          const out: LegEnd = { kind: "exit", pose: exitPose(L.width, pose.y - BIRD.height * scale * 0.2, scale, side) };
          const away = bestPlan(pose, out, scale, avoid);
          const back = bestPlan(entry(side), to, scale, avoid);
          if (away.overlap === 0 && back.overlap === 0) {
            play(away.plan, out, () => {
              pose = entry(side); // unseen, beyond the edge: back in beside the target
              play(back.plan, to, done);
            });
            return;
          }
        }
      }
      play(direct.plan, to, done);
    };

    const play = (best: LegPlan, to: LegEnd, done: () => void) => {
      const scale = scaleFor(window.innerWidth);
      const frames = legFrames(best, WING_RATE, scale, GHOSTS.map((g) => g.lagS));
      const kf = (every: number, k: (p: LegFrame) => Keyframe) =>
        frames.filter((_, i) => i % every === 0 || i === frames.length - 1).map((p) => ({ offset: p.t / best.duration, ...k(p) }));
      const timing: KeyframeAnimationOptions = { duration: best.duration * 1000, easing: "linear", fill: "both" };
      stop();
      bird.style.width = `${(BIRD.width * scale).toFixed(2)}px`;
      anims = [
        bird.animate(kf(2, (p) => ({ transform: `translate3d(${p.x.toFixed(2)}px, ${p.y.toFixed(2)}px, 0) rotate(${f3(p.rot)}deg)` })), timing),
        face.animate(kf(2, (p) => ({ transform: `scaleX(${f3(p.face)})` })), timing),
        feet.animate(kf(4, (p) => ({ transform: `scaleY(${f3(p.feet)})`, opacity: f3(Math.min(1, p.feet * 1.6)) })), timing),
        fold.animate(kf(4, (p) => ({ transform: `scale(${f3(0.9 + 0.1 * p.fold)})`, opacity: f3(p.fold) })), timing),
      ];
      wings.forEach((w, i) => {
        if (!w) return;
        anims.push(
          i === 0
            ? w.animate(kf(1, (p) => ({ transform: wingKeyframe(p.wing, p.fold), opacity: f3(1 - p.fold) })), timing)
            : w.animate(kf(1, (p) => ({ transform: wingKeyframe(p.ghosts[i - 1], 0), opacity: p.blur ? String(GHOSTS[i - 1].opacity) : "0" })), timing),
        );
      });
      setState("fly");
      anims[0].finished.then(
        () => {
          if (disposed) return;
          if (to.kind === "exit") {
            done();
            return;
          }
          const perched = to.kind === "perch";
          pose = { ...to.pose, perched };
          hold(to.pose, perched); // the final pose, then the animations go (no flash between them)
          stop();
          setState(perched ? "perched" : "visit");
          done();
        },
        () => {}, // cancelled: a new page started its own journey
      );
    };

    const inView = (els: HTMLElement[], min: number) => els.filter((el) => (ratio.get(el) ?? 0) >= min);
    /** Where the bird would perch on a branch is fully on screen (the visitor would see it there). */
    const perchOnScreen = (el: HTMLElement) => {
      const L = layerBox();
      const scale = scaleFor(window.innerWidth);
      const p = branchEnd(el, L, scale).pose;
      const top = L.top + p.y, mid = L.left + p.x + (BIRD.width * scale) / 2;
      return top >= 0 && top + BIRD.height * scale <= window.innerHeight && mid >= 0 && mid <= window.innerWidth;
    };
    /** Branches the visitor can see the bird on (their perch on screen), most in view first. */
    const visibleBranches = () =>
      branches()
        .filter((el) => (ratio.get(el) ?? 0) > 0 && perchOnScreen(el))
        .sort((a, b) => (ratio.get(b) ?? 0) - (ratio.get(a) ?? 0));
    const birdOnScreen = () => {
      if (!pose) return false;
      const r = bird.getBoundingClientRect();
      return r.bottom > 0 && r.top < window.innerHeight;
    };
    /** Photographs in view, other than the last one visited and any carrying a branch of their own. */
    const spotsInView = () => inView(visits(), 0.6).filter((el) => el !== lastSpot && !el.parentElement?.querySelector("[data-hb-branch]"));
    let lastSpot: Element | null = null;

    /**
     * A visit: it hovers by a product photograph, then returns to a branch the visitor can see (the nearest
     * one; never a distant, off-screen branch). Only when such a branch exists.
     */
    const visit = (spot: HTMLElement) => {
      if (visibleBranches().length === 0) return false;
      busy = true;
      lastSpot = spot;
      emit("depart", spot, { kind: "visit" });
      fly(visitEnd(spot, layerBox(), scaleFor(window.innerWidth)), () => {
        emit("visit", spot);
        busy = false;
        current = null;
        const y = spot.getBoundingClientRect().top;
        const seen = visibleBranches();
        const home = seen.length
          ? seen.reduce((a, el) => (Math.abs(el.getBoundingClientRect().top - y) < Math.abs(a.getBoundingClientRect().top - y) ? el : a))
          : branches().reduce<HTMLElement | null>((a, el) => (!a || Math.abs(el.getBoundingClientRect().top - y) < Math.abs(a.getBoundingClientRect().top - y) ? el : a), null); // scrolled away meanwhile
        if (home) flyTo(home);
      });
      return true;
    };

    /** Goes to the branch the visitor sees best (if not already there). */
    const decide = () => {
      if (busy || disposed) return;
      const target = visibleBranches()[0];
      if (target && (target !== current || !pose?.perched)) flyTo(target);
    };

    const flyTo = (target: HTMLElement) => {
      busy = true;
      emit("depart", target, { kind: "branch" });
      fly(branchEnd(target, layerBox(), scaleFor(window.innerWidth)), () => {
        current = target;
        busy = false;
        emit("perch", target, { onScreen: perchOnScreen(target) });
        decide();
      });
    };

    /**
     * Its own pace, every 5–9 s for as long as the page is open (never a fixed loop): perched in view, it
     * sometimes visits a photograph in view (and comes back), or moves to another branch in view, or stays.
     * Out of sight, it goes to a branch the visitor can see.
     */
    const wander = () =>
      later(() => {
        if (!busy && pose?.perched && birdOnScreen()) {
          const spots = spotsInView();
          const others = visibleBranches().filter((el) => el !== current);
          const roll = Math.random();
          if (!(spots.length && roll < 0.6 && visit(pick(spots))) && others.length && roll < 0.85) flyTo(pick(others));
        } else decide();
        wander();
      }, 5000 + Math.random() * 4000);

    // Watch the branches and flower points; re-check as late content appears.
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) ratio.set(e.target, e.isIntersecting ? e.intersectionRatio : 0);
        later(decide, 250);
      },
      { threshold: [0, 0.3, 0.55, 0.8, 1] },
    );
    const watch = () => [...branches(), ...visits()].forEach((el) => io.observe(el));

    // Resized: a perched bird moves with its branch (and to the new size).
    const onResize = () =>
      later(() => {
        if (busy || !pose?.perched || !(current instanceof HTMLElement) || !current.isConnected) return;
        const to = branchEnd(current, layerBox(), scaleFor(window.innerWidth));
        pose = { ...to.pose, perched: true };
        hold(to.pose, true);
      }, 200);
    window.addEventListener("resize", onResize);
    // Content above a branch changed height (an accordion, late content): the perched bird stays on its twig.
    const ro = new ResizeObserver(onResize);
    ro.observe(layer);

    // A fresh journey on every page; on the homepage, once the logo intro has gone.
    stop();
    setState("idle");
    const begin = () => {
      watch();
      later(watch, 1500);
      wander();
    };
    const html = document.documentElement;
    let mo: MutationObserver | null = null;
    if (html.getAttribute("data-intro") === "play") {
      mo = new MutationObserver(() => {
        if (html.getAttribute("data-intro") !== "play") {
          mo?.disconnect();
          mo = null;
          begin();
        }
      });
      mo.observe(html, { attributes: true, attributeFilter: ["data-intro"] });
    } else begin();

    return () => {
      disposed = true;
      mo?.disconnect();
      io.disconnect();
      ro.disconnect();
      timers.forEach((id) => window.clearTimeout(id));
      window.removeEventListener("resize", onResize);
      stop(); // no stale or duplicate animations
    };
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
    <div ref={layerRef} aria-hidden="true" className={styles.journey} data-hummingbird-journey data-state={state}>
      <div ref={birdRef} className={styles.jBird} style={{ aspectRatio: `${BIRD.width} / ${BIRD.height}`, transformOrigin: BIRD_ORIGIN }}>
        <div ref={faceRef} className={styles.jFace}>
          {/* The raised wing beats behind the body (with faint trailing copies for the blur of a fast beat). */}
          {GHOSTS.map((_, i) => (
            <span key={i}>{img(A.flightWing, { ...inBird(A.flightWing), transformOrigin: WING_ORIGIN, opacity: 0 }, setWing(i + 1), styles.flightWing)}</span>
          ))}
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
    </div>
  );
}

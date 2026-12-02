"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FocusEvent, type ReactNode } from "react";

interface LoopCarouselProps {
  /** Accessible name, e.g. "Fragrance note collections". */
  label: string;
  /** One element per slide. */
  children: ReactNode[];
  /** Slide widths per breakpoint (Tailwind classes). */
  slideClassName: string;
  /** What the arrows move, for their labels: "Previous collections". */
  controlNoun?: string;
  /** Automatic movement speed in CSS px per second (slow and steady by default). */
  speed?: number;
}

/** Movement (px) before a press counts as a drag rather than a click. */
const DRAG_THRESHOLD = 6;
/** After a touch, drag or arrow press, automatic movement resumes after this pause. */
const RESUME_AFTER_MS = 2500;
const ARROW_MS = 650;

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/**
 * Continuously moving, seamless carousel (no animation library).
 *
 * The slides are rendered twice; the second copy is hidden from assistive
 * technology and the keyboard (inert) and only completes the loop, so the
 * track wraps from the end back to the start without a visible stop. Movement
 * is a GPU transform driven by requestAnimationFrame (no scroll-position
 * rounding, so slow speeds stay smooth).
 *
 * Automatic movement pauses while the pointer is over the carousel, while
 * anything inside has keyboard focus, during and shortly after a touch, drag
 * or arrow press, and while the carousel is off screen or the tab is hidden.
 * With reduced motion it never moves by itself, and arrows jump instead of
 * gliding. (No Pause button, by request.)
 *
 * Images: slides outside the first view should use loading="lazy" (they do not
 * compete with the page's own loading). Cards outside the clipped window would
 * otherwise only start loading as they glide in, so every lazy image is
 * requested once the page has finished loading (when the browser is idle), or
 * earlier if the carousel comes within ~1.5 screens. The duplicate set uses
 * the same URLs (same srcset/sizes), so it never downloads anything twice.
 *
 * Arrows move one card; mouse and touch drag move freely (vertical page
 * scrolling is left to the browser) and settle on the nearest card; the click
 * that ends a drag never opens a link.
 */
export function LoopCarousel({ label, children, slideClassName, controlNoun = "items", speed = 30 }: LoopCarouselProps) {
  const regionRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLUListElement>(null);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [arrowTop, setArrowTop] = useState<number | null>(null);

  // Mutable animation state (no re-render per frame).
  const s = useRef({
    offset: 0,
    setWidth: 0,
    step: 0,
    hover: false,
    focus: false,
    visible: true,
    holdUntil: 0,
    tween: null as null | { from: number; to: number; start: number; ms: number },
    drag: null as null | { x: number; y: number; from: number; id: number; moved: boolean; type: string },
    reduced: false,
  });
  s.current.reduced = reducedMotion;

  const wrap = (x: number) => {
    const w = s.current.setWidth;
    return w > 0 ? ((x % w) + w) % w : 0;
  };
  const paint = useCallback(() => {
    const track = trackRef.current;
    if (track) track.style.transform = `translate3d(${-wrap(s.current.offset).toFixed(2)}px,0,0)`;
  }, []);

  /** Widths of one full set and of one card (+ gap), from the rendered layout. */
  const measure = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const items = track.children;
    const n = children.length;
    if (items.length < n * 2) return;
    const first = items[0] as HTMLElement;
    const clone = items[n] as HTMLElement;
    const second = items[1] as HTMLElement | undefined;
    const old = s.current.setWidth;
    s.current.setWidth = clone.offsetLeft - first.offsetLeft;
    s.current.step = second ? second.offsetLeft - first.offsetLeft : s.current.setWidth;
    if (old > 0 && s.current.setWidth > 0) s.current.offset *= s.current.setWidth / old; // keep position on resize
    const media = first.querySelector<HTMLElement>("[data-carousel-media]");
    const region = regionRef.current;
    if (media && region) setArrowTop(media.getBoundingClientRect().top - region.getBoundingClientRect().top + media.offsetHeight / 2);
    paint();
  }, [children.length, paint]);

  // Reduced motion preference (live).
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // Layout, visibility and the animation loop.
  useEffect(() => {
    const region = regionRef.current;
    const track = trackRef.current;
    if (!region || !track) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(region);
    const io = new IntersectionObserver(([e]) => (s.current.visible = e.isIntersecting), { rootMargin: "100px" });
    io.observe(region);
    // Request every slide image (not each one only as it glides into the clipped window):
    // after the page has loaded, when idle, or as soon as the carousel approaches.
    let warmed = false;
    const warm = () => {
      if (warmed) return;
      warmed = true;
      approach.disconnect();
      for (const img of region.querySelectorAll<HTMLImageElement>('img[loading="lazy"]')) img.loading = "eager";
    };
    const approach = new IntersectionObserver(([e]) => e.isIntersecting && warm(), { rootMargin: "150% 0px" });
    approach.observe(region);
    // Safari has no requestIdleCallback: a short timeout instead.
    const idle = () => (typeof window.requestIdleCallback === "function" ? window.requestIdleCallback(warm, { timeout: 2000 }) : setTimeout(warm, 200));
    if (document.readyState === "complete") idle();
    else window.addEventListener("load", idle, { once: true });

    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const st = s.current;
      const dt = Math.min(64, now - last); // never jump after a hidden tab or a long frame
      last = now;
      if (st.tween) {
        const t = Math.min(1, (now - st.tween.start) / st.tween.ms);
        st.offset = st.tween.from + (st.tween.to - st.tween.from) * easeInOut(t);
        if (t >= 1) {
          st.offset = wrap(st.tween.to);
          st.tween = null;
        }
        paint();
      } else if (!st.reduced && !st.hover && !st.focus && !st.drag && st.visible && now >= st.holdUntil && st.setWidth > 0) {
        st.offset = wrap(st.offset + (speed * dt) / 1000);
        paint();
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      io.disconnect();
      approach.disconnect();
      window.removeEventListener("load", idle);
    };
  }, [measure, paint, speed]);

  /** Glides (or jumps, with reduced motion) to an offset, then holds before moving again. */
  const glideTo = useCallback(
    (to: number) => {
      const st = s.current;
      st.holdUntil = performance.now() + RESUME_AFTER_MS;
      if (st.reduced) {
        st.tween = null;
        st.offset = wrap(to);
        paint();
        return;
      }
      st.tween = { from: st.offset, to, start: performance.now(), ms: ARROW_MS };
    },
    [paint],
  );

  const move = (dir: 1 | -1) => {
    const st = s.current;
    if (!st.step) return;
    // From where the track is heading (a second press continues an unfinished glide).
    const at = st.tween ? st.tween.to : st.offset;
    glideTo((Math.round(at / st.step) + dir) * st.step);
  };

  // Pointer: hover pause (mouse), drag (mouse and touch).
  useEffect(() => {
    const region = regionRef.current;
    const track = trackRef.current;
    if (!region || !track) return;
    const st = s.current;

    const onEnter = (e: PointerEvent) => {
      if (e.pointerType === "mouse") st.hover = true;
    };
    const onLeave = (e: PointerEvent) => {
      if (e.pointerType === "mouse") st.hover = false;
    };
    const onDown = (e: PointerEvent) => {
      if ((e.pointerType === "mouse" && e.button !== 0) || !st.setWidth) return;
      st.tween = null;
      st.drag = { x: e.clientX, y: e.clientY, from: st.offset, id: e.pointerId, moved: false, type: e.pointerType };
    };
    const onMove = (e: PointerEvent) => {
      const d = st.drag;
      if (!d || e.pointerId !== d.id) return;
      const dx = e.clientX - d.x;
      if (!d.moved) {
        // A mostly vertical touch is page scrolling: let it go.
        if (d.type !== "mouse" && Math.abs(e.clientY - d.y) > Math.abs(dx)) {
          st.drag = null;
          return;
        }
        if (Math.abs(dx) < DRAG_THRESHOLD) return;
        d.moved = true;
        track.setPointerCapture(e.pointerId);
        track.dataset.dragging = "true";
      }
      st.offset = d.from - dx;
      paint();
    };
    const onUp = (e: PointerEvent) => {
      const d = st.drag;
      if (!d || e.pointerId !== d.id) return;
      // Also reached through lostpointercapture / window blur, so a lost release never leaves it "dragging".
      st.drag = null;
      st.holdUntil = performance.now() + (d.type === "mouse" ? 0 : RESUME_AFTER_MS);
      if (!d.moved) return;
      delete track.dataset.dragging;
      if (st.step) glideTo(Math.round(st.offset / st.step) * st.step);
      // The click that ends a drag must not follow a link.
      const swallow = (ev: MouseEvent) => {
        ev.preventDefault();
        ev.stopPropagation();
      };
      track.addEventListener("click", swallow, { capture: true, once: true });
      window.setTimeout(() => track.removeEventListener("click", swallow, { capture: true }), 0);
    };
    const onDragStart = (e: DragEvent) => e.preventDefault();
    // Only our own capture ending counts (a touched link's implicit capture is lost when the track
    // takes it over; that bubbles here too and must not end the drag).
    const onLost = (e: PointerEvent) => {
      if (e.target === track) onUp(e);
    };
    const onBlur = () => {
      st.hover = false;
      if (st.drag) onUp(new PointerEvent("pointercancel", { pointerId: st.drag.id }));
    };

    region.addEventListener("pointerenter", onEnter);
    region.addEventListener("pointerleave", onLeave);
    track.addEventListener("pointerdown", onDown);
    track.addEventListener("pointermove", onMove);
    track.addEventListener("pointerup", onUp);
    track.addEventListener("pointercancel", onUp);
    track.addEventListener("lostpointercapture", onLost);
    track.addEventListener("dragstart", onDragStart);
    window.addEventListener("blur", onBlur);
    return () => {
      region.removeEventListener("pointerenter", onEnter);
      region.removeEventListener("pointerleave", onLeave);
      track.removeEventListener("pointerdown", onDown);
      track.removeEventListener("pointermove", onMove);
      track.removeEventListener("pointerup", onUp);
      track.removeEventListener("pointercancel", onUp);
      track.removeEventListener("lostpointercapture", onLost);
      track.removeEventListener("dragstart", onDragStart);
      window.removeEventListener("blur", onBlur);
    };
  }, [glideTo, paint]);

  // Keyboard: pause while keyboard focus is inside; bring a focused card fully into view.
  // (A mouse press also focuses the link or arrow it lands on: that must not stop the movement.)
  const onFocus = (e: FocusEvent<HTMLDivElement>) => {
    const st = s.current;
    if (!(e.target as HTMLElement).matches(":focus-visible")) return;
    st.focus = true;
    const track = trackRef.current;
    const slide = (e.target as HTMLElement).closest<HTMLElement>("[data-loop-slide]");
    if (!track || !slide || !st.setWidth) return;
    const first = track.firstElementChild as HTMLElement;
    const left = slide.offsetLeft - first.offsetLeft;
    const region = regionRef.current!.getBoundingClientRect();
    const box = slide.getBoundingClientRect();
    if (box.left < region.left || box.right > region.right) glideTo(left);
  };
  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) s.current.focus = false;
  };

  const arrowClass =
    "absolute z-10 inline-flex size-12 -translate-y-1/2 items-center justify-center rounded-full border border-brand-gold/40 bg-white text-brand-black shadow-[0_8px_20px_-8px_rgba(23,23,23,0.35)] transition-[background-color,transform,translate,scale] duration-200 hover:bg-brand-ivory active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold motion-reduce:transition-none max-sm:hidden";
  const arrowStyle = { top: arrowTop ?? "38%" };
  const slides = (copy: 0 | 1) =>
    children.map((child, i) => (
      <li
        key={`${copy}-${i}`}
        data-loop-slide={copy === 0 ? i : undefined}
        aria-roledescription={copy === 0 ? "slide" : undefined}
        aria-label={copy === 0 ? `${i + 1} of ${children.length}` : undefined}
        aria-hidden={copy === 1 ? true : undefined}
        inert={copy === 1}
        className={`shrink-0 ${slideClassName}`}
      >
        {child}
      </li>
    ));

  return (
    <div>
      <div
        ref={regionRef}
        role="region"
        aria-roledescription="carousel"
        aria-label={label}
        className="relative"
        onFocus={onFocus}
        onBlur={onBlur}
        data-loop-carousel
      >
        {/* Full-bleed window (a size container: slides are sized in cqw): cards glide in and out at the screen edges. overflow-x: clip (not hidden) so focus can never scroll it. */}
        <div className="@container -mx-4 overflow-x-clip sm:-mx-8">
          <ul
            ref={trackRef}
            className="flex w-max cursor-grab touch-pan-y gap-4 px-4 pt-2 pb-7 will-change-transform select-none data-[dragging=true]:cursor-grabbing sm:gap-5 sm:px-8 lg:gap-6"
            data-carousel-track
          >
            {slides(0)}
            {slides(1)}
          </ul>
        </div>
        <button type="button" onClick={() => move(-1)} aria-label={`Previous ${controlNoun}`} className={`${arrowClass} -left-1 sm:-left-3`} style={arrowStyle} data-carousel-prev>
          <ChevronLeft aria-hidden="true" className="size-5" strokeWidth={2.25} />
        </button>
        <button type="button" onClick={() => move(1)} aria-label={`Next ${controlNoun}`} className={`${arrowClass} -right-1 sm:-right-3`} style={arrowStyle} data-carousel-next>
          <ChevronRight aria-hidden="true" className="size-5" strokeWidth={2.25} />
        </button>
      </div>
    </div>
  );
}

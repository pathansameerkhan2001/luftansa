"use client";

import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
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
  /**
   * Opt-in autoplay: advance one card every `autoplayMs` (with the same glide as
   * the arrows). Off by default: other carousels never move by themselves.
   */
  autoplayMs?: number;
}

/** Movement (px) before a press counts as a drag rather than a click. */
const DRAG_THRESHOLD = 6;
const ARROW_MS = 650;

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/**
 * Seamless looping carousel (no animation library). Without `autoplayMs` it
 * never moves by itself: only the arrows and mouse/touch drag move it.
 *
 * Autoplay (opt-in): one card every `autoplayMs`, using the arrows' glide (the
 * frame loop still runs only while a card is gliding, never continuously). It
 * pauses while the pointer is over the carousel, while anything in it has
 * keyboard focus, while it is being dragged or swiped, while it is out of view
 * or the tab is hidden, and with the Pause button (WCAG 2.2.2). Any manual move
 * restarts the wait. Visitors who prefer reduced motion get no autoplay (and
 * no Pause button, since nothing moves).
 *
 * The slides are rendered twice; the second copy is hidden from assistive
 * technology and the keyboard (inert) and only completes the loop, so the
 * track wraps from the end back to the start without a visible stop. An arrow
 * press glides one card (a short requestAnimationFrame tween that runs only
 * while it is moving); with reduced motion, arrows jump instead of gliding.
 *
 * Images: slides should use loading="lazy" (they do not compete with the
 * page's own loading). Cards outside the clipped window would otherwise only
 * start loading as they glide in, so every lazy image is requested once the
 * carousel comes within ~1.5 screens (never before: nothing is downloaded for
 * a visitor who does not scroll that far). The duplicate set uses
 * the same URLs (same srcset/sizes), so it never downloads anything twice.
 *
 * Arrows move one card; mouse and touch drag, and trackpad sideways scrolling,
 * move freely (vertical page scrolling is left to the browser) and settle on
 * the nearest card; the click that ends a drag never opens a link. Only
 * keyboard focus pauses autoplay (a clicked or tapped arrow keeps focus).
 */
export function LoopCarousel({ label, children, slideClassName, controlNoun = "items", autoplayMs }: LoopCarouselProps) {
  const regionRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLUListElement>(null);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [arrowTop, setArrowTop] = useState<number | null>(null);
  /** Starts the glide loop (set by the layout effect; a no-op before mount). */
  const startGlide = useRef<() => void>(() => {});
  // Autoplay state (only used with autoplayMs).
  const [userPaused, setUserPaused] = useState(false);
  const [hovering, setHovering] = useState(false);
  const [focusWithin, setFocusWithin] = useState(false);
  const [inView, setInView] = useState(false);
  const [pageVisible, setPageVisible] = useState(true);
  /** Bumped by every move, so the autoplay wait restarts after manual navigation. */
  const [moves, setMoves] = useState(0);

  // Mutable animation state (no re-render per frame).
  const s = useRef({
    offset: 0,
    setWidth: 0,
    step: 0,
    tween: null as null | { from: number; to: number; start: number; ms: number },
    drag: null as null | { x: number; y: number; from: number; id: number; moved: boolean; type: string },
    /** Until when a trackpad / sideways wheel gesture counts as in progress (performance.now()). */
    wheelUntil: 0,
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
    // Request every slide image (not each one only as it glides into the clipped window) once the
    // carousel is within ~1.5 screens. Never earlier: a visitor who does not scroll down does not
    // download them, and they never compete with the images at the top of the page.
    let warmed = false;
    const warm = () => {
      if (warmed) return;
      warmed = true;
      approach.disconnect();
      for (const img of region.querySelectorAll<HTMLImageElement>('img[loading="lazy"]')) img.loading = "eager";
    };
    const approach = new IntersectionObserver(([e]) => e.isIntersecting && warm(), { rootMargin: "150% 0px" });
    approach.observe(region);

    // Glide loop: runs only while an arrow glide is in progress, then stops.
    let frame = 0;
    const tick = (now: number) => {
      frame = 0;
      const st = s.current;
      if (!st.tween) return;
      const t = Math.min(1, (now - st.tween.start) / st.tween.ms);
      st.offset = st.tween.from + (st.tween.to - st.tween.from) * easeInOut(t);
      if (t >= 1) {
        st.offset = wrap(st.tween.to);
        st.tween = null;
      }
      paint();
      if (st.tween) frame = requestAnimationFrame(tick);
    };
    startGlide.current = () => {
      if (!frame) frame = requestAnimationFrame(tick);
    };
    return () => {
      startGlide.current = () => {};
      cancelAnimationFrame(frame);
      ro.disconnect();
      approach.disconnect();
    };
  }, [measure, paint]);

  /** Glides (or jumps, with reduced motion) to an offset. */
  const glideTo = useCallback(
    (to: number) => {
      const st = s.current;
      if (st.reduced) {
        st.tween = null;
        st.offset = wrap(to);
        paint();
        return;
      }
      st.tween = { from: st.offset, to, start: performance.now(), ms: ARROW_MS };
      startGlide.current();
    },
    [paint],
  );

  const move = useCallback(
    (dir: 1 | -1) => {
      const st = s.current;
      if (!st.step) return;
      // From where the track is heading (a second press continues an unfinished glide).
      const at = st.tween ? st.tween.to : st.offset;
      glideTo((Math.round(at / st.step) + dir) * st.step);
      setMoves((n) => n + 1);
    },
    [glideTo],
  );

  // Autoplay: visibility of the carousel and of the tab.
  useEffect(() => {
    if (!autoplayMs) return;
    const region = regionRef.current;
    if (!region) return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.25 });
    io.observe(region);
    const onVisibility = () => setPageVisible(document.visibilityState === "visible");
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [autoplayMs]);

  const autoplaying = Boolean(autoplayMs) && !reducedMotion && !userPaused && !hovering && !focusWithin && inView && pageVisible;
  useEffect(() => {
    if (!autoplaying || !autoplayMs) return;
    const id = window.setTimeout(() => {
      // Never fights a drag, swipe or trackpad scroll in progress: wait for the next turn instead.
      if (s.current.drag || performance.now() < s.current.wheelUntil) setMoves((n) => n + 1);
      else move(1);
    }, autoplayMs);
    return () => window.clearTimeout(id);
  }, [autoplaying, autoplayMs, moves, move]);

  // Pointer: drag (mouse and touch).
  useEffect(() => {
    const region = regionRef.current;
    const track = trackRef.current;
    if (!region || !track) return;
    const st = s.current;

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
      if (!d.moved) return;
      delete track.dataset.dragging;
      if (st.step) glideTo(Math.round(st.offset / st.step) * st.step);
      setMoves((n) => n + 1);
      // The click that ends a drag must not follow a link.
      const swallow = (ev: MouseEvent) => {
        ev.preventDefault();
        ev.stopPropagation();
      };
      track.addEventListener("click", swallow, { capture: true, once: true });
      window.setTimeout(() => track.removeEventListener("click", swallow, { capture: true }), 0);
    };
    const onDragStart = (e: DragEvent) => e.preventDefault();
    // Trackpad two-finger sideways scroll (and Shift + mouse wheel) moves the cards; vertical scrolling
    // stays with the page. When the gesture stops, the track settles on the nearest card.
    let settle = 0;
    const onWheel = (e: WheelEvent) => {
      if (!st.setWidth || e.ctrlKey) return; // ctrl + wheel is the browser's zoom
      const px = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? region.clientWidth : 1;
      const dx = e.shiftKey && e.deltaX === 0 ? e.deltaY : e.deltaX;
      if (Math.abs(dx) <= Math.abs(e.shiftKey ? 0 : e.deltaY)) return;
      e.preventDefault(); // not the page's sideways scroll or the browser's back/forward swipe
      st.tween = null;
      st.offset += dx * px;
      st.wheelUntil = performance.now() + 400;
      paint();
      window.clearTimeout(settle);
      settle = window.setTimeout(() => {
        if (st.step) glideTo(Math.round(st.offset / st.step) * st.step);
        setMoves((n) => n + 1);
      }, 140);
    };
    // Only our own capture ending counts (a touched link's implicit capture is lost when the track
    // takes it over; that bubbles here too and must not end the drag).
    const onLost = (e: PointerEvent) => {
      if (e.target === track) onUp(e);
    };
    const onBlur = () => {
      if (st.drag) onUp(new PointerEvent("pointercancel", { pointerId: st.drag.id }));
    };

    track.addEventListener("pointerdown", onDown);
    track.addEventListener("pointermove", onMove);
    track.addEventListener("pointerup", onUp);
    track.addEventListener("pointercancel", onUp);
    track.addEventListener("lostpointercapture", onLost);
    track.addEventListener("dragstart", onDragStart);
    region.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("blur", onBlur);
    return () => {
      track.removeEventListener("pointerdown", onDown);
      track.removeEventListener("pointermove", onMove);
      track.removeEventListener("pointerup", onUp);
      track.removeEventListener("pointercancel", onUp);
      track.removeEventListener("lostpointercapture", onLost);
      track.removeEventListener("dragstart", onDragStart);
      region.removeEventListener("wheel", onWheel);
      window.clearTimeout(settle);
      window.removeEventListener("blur", onBlur);
    };
  }, [glideTo, paint]);

  // Keyboard: bring a focused card fully into view (mouse focus never moves the track).
  // Only keyboard focus pauses autoplay: a mouse click or a tap on an arrow or card also focuses it,
  // and that focus stays until something else is clicked, which used to stop autoplay for good.
  const onFocus = (e: FocusEvent<HTMLDivElement>) => {
    const keyboard = (e.target as HTMLElement).matches(":focus-visible");
    setFocusWithin(keyboard);
    const st = s.current;
    if (!keyboard) return;
    const track = trackRef.current;
    const slide = (e.target as HTMLElement).closest<HTMLElement>("[data-loop-slide]");
    if (!track || !slide || !st.setWidth) return;
    const first = track.firstElementChild as HTMLElement;
    const left = slide.offsetLeft - first.offsetLeft;
    const region = regionRef.current!.getBoundingClientRect();
    const box = slide.getBoundingClientRect();
    if (box.left < region.left || box.right > region.right) glideTo(left);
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
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocusWithin(false);
        }}
        onPointerEnter={(e) => e.pointerType === "mouse" && setHovering(true)}
        onPointerLeave={(e) => e.pointerType === "mouse" && setHovering(false)}
        onKeyDown={(e) => {
          // Left/Right arrow keys: on a card, focus moves to the next/previous card (brought into view
          // by onFocus, so focus never sits on a card that has slid away); elsewhere, the track moves.
          if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
          e.preventDefault();
          const dir = e.key === "ArrowRight" ? 1 : -1;
          const slide = (e.target as HTMLElement).closest<HTMLElement>("[data-loop-slide]");
          const slides = slide ? [...e.currentTarget.querySelectorAll<HTMLElement>("[data-loop-slide]")] : [];
          if (slide && slides.length > 1) {
            const next = slides[(slides.indexOf(slide) + dir + slides.length) % slides.length];
            const target = next.querySelector<HTMLElement>("a[href], button:not([disabled])");
            if (target) {
              target.focus();
              return;
            }
          }
          move(dir);
        }}
        data-loop-carousel
        data-autoplay={autoplayMs ? (autoplaying ? "running" : "paused") : undefined}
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
      {autoplayMs ? (
        // Hidden by CSS for reduced motion (nothing moves then), so the layout never changes after hydration.
        <div className="-mt-2 flex justify-center motion-reduce:hidden">
          <button
            type="button"
            onClick={() => setUserPaused((p) => !p)}
            aria-label={userPaused ? `Play ${controlNoun} slideshow` : `Pause ${controlNoun} slideshow`}
            className="inline-flex h-10 items-center gap-2 rounded-full border border-brand-gold/45 bg-white/70 px-4 text-[11.5px] font-semibold tracking-[0.14em] text-brand-black uppercase transition-colors hover:bg-brand-ivory focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold"
            data-carousel-toggle
          >
            {userPaused ? <Play aria-hidden="true" className="size-3.5" strokeWidth={2} /> : <Pause aria-hidden="true" className="size-3.5" strokeWidth={2} />}
            <span aria-hidden="true">{userPaused ? "Play" : "Pause"}</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}

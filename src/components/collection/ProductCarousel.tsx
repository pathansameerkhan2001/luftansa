"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

interface ProductCarouselProps {
  /** Accessible name, e.g. "Personality Collection products". */
  label: string;
  children: ReactNode[];
  /** Slide widths per breakpoint. Default: one card with a peek on phones, two from `sm`. */
  slideClassName?: string;
  /**
   * Track edges and padding: horizontal bleed/inset (with matching scroll padding so
   * cards snap to the content edge) and room for card shadows and hover lift, which
   * the scroll box would otherwise clip.
   */
  trackClassName?: string;
  /** Arrows only from `sm` (phones swipe) and hidden, not dimmed, at the ends. */
  subtleArrows?: boolean;
  /** What the controls move, for their labels: "Previous products", "Next collections". */
  controlNoun?: string;
  /** Mouse drag to scroll (touch and trackpads always scroll natively). */
  drag?: boolean;
}

const DEFAULT_SLIDE = "w-[82%] max-w-[340px] sm:w-[calc((100%-1.25rem)/2)] sm:max-w-none 2xl:w-[calc((100%-1.5rem)/2)]";
/** Movement (px) before a mouse press counts as a drag rather than a click. */
const DRAG_THRESHOLD = 6;

/**
 * Horizontal product carousel, one per collection panel (each keeps its own
 * state, so one panel's controls never move the other). Native scroll-snap
 * gives smooth touch swipe; previous/next arrows and pagination dots page by
 * one card. Two cards are visible from the `sm` breakpoint, one with a peek of
 * the next on phones. Cards are centred when they all fit, and the controls
 * are then hidden. No animation library; reduced motion jumps instead of
 * gliding. Optionally (`drag`), a mouse can drag the track: snapping pauses
 * while dragging, the track then settles on the nearest card, and the click
 * that ends a drag never opens a link.
 */
export function ProductCarousel({
  label,
  children,
  slideClassName = DEFAULT_SLIDE,
  trackClassName = "-mx-1 px-1 scroll-px-1 pt-1 pb-2",
  controlNoun = "products",
  drag = false,
  subtleArrows = false,
}: ProductCarouselProps) {
  const trackRef = useRef<HTMLUListElement>(null);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(0);
  const [arrowTop, setArrowTop] = useState<number | null>(null);

  /** Distance between two neighbouring cards (card width + gap). */
  const stepSize = useCallback(() => {
    const track = trackRef.current;
    const first = track?.firstElementChild as HTMLElement | null;
    if (!track || !first) return 0;
    const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
    return first.offsetWidth + gap;
  }, []);

  const update = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const max = track.scrollWidth - track.clientWidth;
    const step = stepSize();
    // A last, partial step still counts (slides narrower than an exact fraction of the
    // track leave one): the last position is the end of the track, the snap point the
    // last cards clamp to. Exact fits (e.g. two-up panels) count as before.
    const count = max > 4 && step > 0 ? Math.ceil(max / step - 0.02) + 1 : 1;
    setPages(count);
    const atEnd = track.scrollLeft >= max - 2;
    setPage(count > 1 ? (atEnd ? count - 1 : Math.min(count - 2, Math.round(track.scrollLeft / step))) : 0);

    // Centre the arrows on the product photograph rather than the whole card.
    const media = track.querySelector<HTMLElement>("[data-carousel-media]");
    if (media) {
      const t = track.getBoundingClientRect();
      const m = media.getBoundingClientRect();
      setArrowTop(m.top - t.top + m.height / 2);
    }
  }, [stepSize]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    update();
    track.addEventListener("scroll", update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(track);
    return () => {
      track.removeEventListener("scroll", update);
      ro.disconnect();
    };
  }, [update]);

  // Mouse drag (opt-in). Pointer events on the track; touch keeps native scrolling.
  useEffect(() => {
    const track = trackRef.current;
    if (!drag || !track) return;
    let start: { x: number; left: number; id: number } | null = null;
    let dragging = false;
    let settle = 0;

    const end = () => {
      const wasDragging = dragging;
      start = null;
      dragging = false;
      if (!wasDragging) return;
      // Settle on the nearest card, then restore snapping (no jump: it is already on a snap point).
      const step = stepSize();
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (step > 0) track.scrollTo({ left: Math.round(track.scrollLeft / step) * step, behavior: reduceMotion ? "auto" : "smooth" });
      window.clearTimeout(settle);
      settle = window.setTimeout(() => delete track.dataset.dragging, reduceMotion ? 0 : 450);
      // The click that ends a drag must not follow a link.
      const swallow = (e: MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
      };
      track.addEventListener("click", swallow, { capture: true, once: true });
      window.setTimeout(() => track.removeEventListener("click", swallow, { capture: true }), 0);
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.button !== 0 || track.scrollWidth <= track.clientWidth) return;
      start = { x: e.clientX, left: track.scrollLeft, id: e.pointerId };
    };
    const onMove = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return;
      const dx = e.clientX - start.x;
      if (!dragging) {
        if (Math.abs(dx) < DRAG_THRESHOLD) return;
        dragging = true;
        window.clearTimeout(settle);
        track.dataset.dragging = "true";
        track.setPointerCapture(e.pointerId);
      }
      track.scrollLeft = start.left - dx;
    };
    const onDragStart = (e: DragEvent) => e.preventDefault(); // no native image/link ghost drag

    track.addEventListener("pointerdown", onDown);
    track.addEventListener("pointermove", onMove);
    track.addEventListener("pointerup", end);
    track.addEventListener("pointercancel", end);
    track.addEventListener("lostpointercapture", end);
    track.addEventListener("dragstart", onDragStart);
    return () => {
      window.clearTimeout(settle);
      track.removeEventListener("pointerdown", onDown);
      track.removeEventListener("pointermove", onMove);
      track.removeEventListener("pointerup", end);
      track.removeEventListener("pointercancel", end);
      track.removeEventListener("lostpointercapture", end);
      track.removeEventListener("dragstart", onDragStart);
    };
  }, [drag, stepSize]);

  const goTo = (index: number) => {
    const track = trackRef.current;
    if (!track) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const target = Math.max(0, Math.min(pages - 1, index));
    track.scrollTo({ left: Math.min(target * stepSize(), track.scrollWidth - track.clientWidth), behavior: reduceMotion ? "auto" : "smooth" });
  };

  const scrollable = pages > 1;
  const arrowClass = `absolute z-10 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-full border border-brand-gold/40 bg-white text-brand-black shadow-[0_8px_20px_-8px_rgba(23,23,23,0.35)] transition-[opacity,background-color,transform] duration-200 hover:bg-brand-ivory active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold disabled:pointer-events-none ${subtleArrows ? "disabled:opacity-0" : "disabled:opacity-35"} motion-reduce:transition-none sm:size-12`;
  const arrowStyle = { top: arrowTop ?? "38%" };
  // Subtle: arrows only from `sm` (phones swipe), and gone (not dimmed) at the ends.
  const arrowExtra = subtleArrows ? " max-sm:hidden" : "";

  return (
    <div role="region" aria-roledescription="carousel" aria-label={label} className="relative" data-carousel>
      <ul
        ref={trackRef}
        className={`flex snap-x snap-mandatory gap-4 overflow-x-auto overscroll-x-contain [justify-content:safe_center] [scrollbar-width:none] sm:gap-5 2xl:gap-6 [&::-webkit-scrollbar]:hidden ${trackClassName} ${
          drag && scrollable ? "cursor-grab data-[dragging=true]:cursor-grabbing data-[dragging=true]:snap-none data-[dragging=true]:select-none" : ""
        }`}
        data-carousel-track
      >
        {children.map((child, i) => (
          <li
            key={i}
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${children.length}`}
            className={`shrink-0 snap-start ${slideClassName}`}
          >
            {child}
          </li>
        ))}
      </ul>

      {scrollable ? (
        <>
          <button type="button" onClick={() => goTo(page - 1)} disabled={page === 0} aria-label={`Previous ${controlNoun}`} className={`${arrowClass} -left-2 sm:-left-5${arrowExtra}`} style={arrowStyle} data-carousel-prev>
            <ChevronLeft aria-hidden="true" className="size-5" strokeWidth={2.25} />
          </button>
          <button type="button" onClick={() => goTo(page + 1)} disabled={page >= pages - 1} aria-label={`Next ${controlNoun}`} className={`${arrowClass} -right-2 sm:-right-5${arrowExtra}`} style={arrowStyle} data-carousel-next>
            <ChevronRight aria-hidden="true" className="size-5" strokeWidth={2.25} />
          </button>
          <div className="mt-3 flex justify-center" data-carousel-dots>
            {Array.from({ length: pages }, (_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => goTo(i)}
                aria-label={`Go to position ${i + 1} of ${pages}`}
                aria-current={i === page ? "true" : undefined}
                className="group/dot inline-flex size-7 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand-gold"
              >
                <span
                  aria-hidden="true"
                  className={`block size-2.5 rounded-full border border-brand-gold transition-colors duration-300 motion-reduce:transition-none ${i === page ? "bg-brand-gold" : "bg-transparent group-hover/dot:bg-brand-gold/30"}`}
                />
              </button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

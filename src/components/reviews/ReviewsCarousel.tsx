"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Children, useCallback, useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Review cards in one horizontal row: three at a time on desktop (lg), two on
 * tablets (sm), one on phones. Native scrolling with snap points, so touch
 * swipe, trackpad and Shift + wheel scrolling all work without script; the
 * script only adds Previous / Next, page dots and their state.
 *
 * Never moves by itself (the reviews are for reading). Smooth scrolling unless
 * the visitor prefers reduced motion. The row is clipped to the section, so
 * the page itself never scrolls sideways. The cards are server-rendered list
 * items (<li>), passed as children.
 */
export function ReviewsCarousel({ label, children }: { label: string; children: ReactNode }) {
  const trackRef = useRef<HTMLUListElement>(null);
  const count = Children.count(children);
  const [view, setView] = useState({ page: 0, pages: 1, perView: 1 });

  /** Cards per view, pages and the current page, from the rendered layout. */
  const sync = useCallback(() => {
    const track = trackRef.current;
    if (!track || track.children.length === 0) return;
    const [first, second] = track.children as unknown as HTMLElement[];
    const step = second ? second.offsetLeft - first.offsetLeft : track.clientWidth;
    const perView = Math.max(1, Math.round((track.clientWidth + (step - first.offsetWidth)) / step));
    const pages = Math.max(1, Math.ceil(count / perView));
    const max = track.scrollWidth - track.clientWidth;
    const page = track.scrollLeft >= max - 2 ? pages - 1 : Math.min(pages - 1, Math.round(track.scrollLeft / (perView * step)));
    setView((v) => (v.page === page && v.pages === pages && v.perView === perView ? v : { page, pages, perView }));
  }, [count]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    sync();
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(sync);
    };
    track.addEventListener("scroll", onScroll, { passive: true });
    const ro = new ResizeObserver(sync);
    ro.observe(track);
    return () => {
      cancelAnimationFrame(frame);
      track.removeEventListener("scroll", onScroll);
      ro.disconnect();
    };
  }, [sync]);

  const goTo = (page: number) => {
    const track = trackRef.current;
    if (!track) return;
    const target = ((page % view.pages) + view.pages) % view.pages; // wraps: Next on the last page returns to the first
    const card = track.children[Math.min(count - 1, target * view.perView)] as HTMLElement | undefined;
    if (!card) return;
    const first = track.children[0] as HTMLElement;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.scrollTo({ left: Math.min(card.offsetLeft - first.offsetLeft, track.scrollWidth - track.clientWidth), behavior: reduced ? "auto" : "smooth" });
  };

  const arrow =
    "inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-brand-gold/45 bg-white text-brand-black shadow-[0_6px_16px_-8px_rgba(23,23,23,0.3)] transition-[background-color,scale] duration-200 hover:bg-brand-ivory active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold motion-reduce:transition-none";

  return (
    <div role="region" aria-roledescription="carousel" aria-label={label} data-reviews-carousel>
      {/* Focusable so keyboard users can scroll it with the arrow keys too. Padded (and pulled out by the same amount) so the cards' shadows are not clipped. */}
      <ul
        ref={trackRef}
        tabIndex={0}
        aria-label={label}
        className="-mx-3 flex snap-x snap-mandatory scroll-px-3 gap-4 overflow-x-auto overscroll-x-contain px-3 pt-2 pb-9 [scrollbar-width:none] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold sm:gap-5 lg:gap-6 [&::-webkit-scrollbar]:hidden"
        data-reviews-track
      >
        {children}
      </ul>

      {count > 1 ? (
        // Always rendered (fixed height), only hidden while every card fits: no layout shift when the script measures.
        <div className={`-mt-3 flex h-11 items-center justify-center gap-3 sm:gap-4 ${view.pages > 1 ? "" : "invisible"}`} data-reviews-controls>
          <button type="button" onClick={() => goTo(view.page - 1)} aria-label="Previous reviews" className={arrow} data-reviews-prev>
            <ChevronLeft aria-hidden="true" className="size-5" strokeWidth={2} />
          </button>
          <ul className="flex items-center" aria-label="Review pages">
            {Array.from({ length: view.pages }, (_, i) => (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => goTo(i)}
                  aria-label={`Reviews page ${i + 1} of ${view.pages}`}
                  aria-current={i === view.page ? "true" : undefined}
                  className="group/dot inline-flex size-7 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-brand-gold"
                >
                  <span
                    aria-hidden="true"
                    className={`block h-2 rounded-full transition-[width,background-color] duration-300 motion-reduce:transition-none ${
                      i === view.page ? "w-6 bg-brand-gold" : "w-2 bg-brand-black/20 group-hover/dot:bg-brand-black/40"
                    }`}
                  />
                </button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => goTo(view.page + 1)} aria-label="Next reviews" className={arrow} data-reviews-next>
            <ChevronRight aria-hidden="true" className="size-5" strokeWidth={2} />
          </button>
        </div>
      ) : null}
    </div>
  );
}

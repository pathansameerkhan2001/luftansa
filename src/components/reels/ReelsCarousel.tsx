"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight, Play } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { revealClass, useReveal } from "@/components/motion/Reveal";
import type { ReelView } from "@/lib/cms/modules/reels";
import { InstagramGlyph } from "./InstagramGlyph";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold";

const prefersReducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Rendered card widths (see the slide classes in ReelsCarousel), so the image loader picks a fitting size. */
const THUMBNAIL_SIZES = "(min-width: 1280px) 264px, (min-width: 1024px) 250px, (min-width: 640px) 230px, (min-width: 480px) 44vw, 68vw";

/**
 * One Reel in the Reel's 9:16 frame, opening the Reel on Instagram (new tab):
 * its custom thumbnail (resized by the site's own /media route) with a play
 * icon, or else the branded Luftansa tile. The tile is always underneath, so
 * a thumbnail that is still loading or fails to load never leaves a broken or
 * empty frame. No video or Instagram script is loaded on the site. Below it:
 * fragrance label, title, caption and, when a product is linked and visible,
 * a Shop link.
 */
function ReelCard({ reel }: { reel: ReelView }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const thumbnail = reel.thumbnail && reel.thumbnail.src !== failedSrc ? reel.thumbnail : undefined;
  return (
    <div className="flex h-full flex-col" data-reel={reel.id}>
      <a
        href={reel.instagramUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Watch "${reel.title}" on Instagram (opens in a new tab)`}
        className={`group relative block aspect-[9/16] overflow-hidden rounded-[22px] bg-[radial-gradient(120%_70%_at_50%_0%,#fffaf1_0%,var(--brand-cream)_55%,#ecdfc6_100%)] shadow-[0_18px_36px_-22px_rgba(60,45,20,0.55)] ring-1 ring-brand-gold/25 transition-[box-shadow,transform,translate,scale] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-safe:hover:-translate-y-1 hover:shadow-[0_26px_46px_-24px_rgba(60,45,20,0.6)] motion-reduce:transition-none ${FOCUS}`}
        data-reel-instagram
        data-reel-thumbnail={thumbnail ? "custom" : "branded"}
      >
        {/* Fine inner gold frame and a soft glow behind the play button. */}
        <span aria-hidden="true" className="pointer-events-none absolute inset-2.5 rounded-[16px] ring-1 ring-brand-gold/35" />
        <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-[38%] mx-auto size-44 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(198,167,106,0.28),rgba(198,167,106,0))]" />

        <span aria-hidden="true" className="absolute inset-x-0 top-7 text-center font-serif text-[26px] leading-none font-semibold text-brand-black/85 italic">
          Luftansa
        </span>
        <span aria-hidden="true" className="absolute top-3 right-3 inline-flex size-10 items-center justify-center rounded-full bg-white/85 shadow-sm ring-1 ring-brand-gold/40">
          <InstagramGlyph className="size-5" />
        </span>

        <span aria-hidden="true" className="absolute inset-x-0 top-[38%] flex -translate-y-1/2 justify-center">
          <span className="inline-flex size-16 items-center justify-center rounded-full bg-brand-black text-white shadow-[0_12px_26px_-12px_rgba(23,23,23,0.7)] ring-4 ring-white/70 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-safe:group-hover:scale-105">
            <Play className="ml-1 size-6 fill-white" strokeWidth={1.5} />
          </span>
        </span>

        <span aria-hidden="true" className="absolute inset-x-0 bottom-6 flex flex-col items-center gap-2">
          <span className="h-px w-10 bg-brand-gold" />
          <span className="text-[10.5px] font-semibold tracking-[0.24em] text-brand-black/80 uppercase">Watch on Instagram</span>
        </span>

        {thumbnail ? (
          <>
            <Image
              src={thumbnail.src}
              alt=""
              fill
              sizes={THUMBNAIL_SIZES}
              className="object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-safe:group-hover:scale-[1.03]"
              style={{ objectPosition: thumbnail.position }}
              onError={() => setFailedSrc(thumbnail.src)}
            />
            {/* Soft scrims keep the badge and label legible on any photo; the inner gold frame stays on top. */}
            <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/25 to-transparent" />
            <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-black/55 to-transparent" />
            <span aria-hidden="true" className="pointer-events-none absolute inset-2.5 rounded-[16px] ring-1 ring-white/30" />
            <span aria-hidden="true" className="absolute top-3 right-3 inline-flex size-10 items-center justify-center rounded-full bg-white/85 shadow-sm ring-1 ring-brand-gold/40">
              <InstagramGlyph className="size-5" />
            </span>
            <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center">
              <span className="inline-flex size-14 items-center justify-center rounded-full bg-black/35 text-white ring-1 ring-white/60 backdrop-blur-[2px] transition-[transform,background-color,translate,scale] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:bg-black/50 motion-safe:group-hover:scale-105">
                <Play className="ml-0.5 size-5 fill-white" strokeWidth={1.5} />
              </span>
            </span>
            <span aria-hidden="true" className="absolute inset-x-0 bottom-6 flex flex-col items-center gap-2">
              <span className="h-px w-10 bg-brand-gold" />
              <span className="text-[10.5px] font-semibold tracking-[0.24em] text-white uppercase [text-shadow:0_1px_6px_rgba(0,0,0,0.45)]">Watch on Instagram</span>
            </span>
          </>
        ) : null}
      </a>

      <div className="mt-3.5 flex flex-1 flex-col px-1">
        {reel.fragranceName ? (
          <p className="text-[10.5px] font-semibold tracking-[0.24em] text-[#8C6D37] uppercase">{reel.fragranceName}</p>
        ) : null}
        <h3 className="mt-1 font-serif text-[18px] leading-snug font-semibold text-balance text-brand-black">{reel.title}</h3>
        {reel.caption ? <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-brand-text/70">{reel.caption}</p> : null}
        {reel.product ? (
          <Link
            href={reel.product.href}
            className={`group/shop mt-3 inline-flex items-center gap-1.5 self-start text-[11.5px] font-semibold tracking-[0.14em] text-brand-black uppercase underline-offset-4 hover:underline ${FOCUS}`}
            data-reel-shop
          >
            Shop {reel.product.name}
            <ArrowRight aria-hidden="true" className="size-3.5 transition-transform group-hover/shop:translate-x-0.5 motion-reduce:transition-none" strokeWidth={2} />
          </Link>
        ) : null}
      </div>
    </div>
  );
}

/** Horizontal Reel collection: native scroll-snap (touch swipe), arrows and page dots. */
export function ReelsCarousel({ reels }: { reels: readonly ReelView[] }) {
  const trackRef = useRef<HTMLUListElement>(null);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(0);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);
  const reveal = useReveal(trackRef, 0.1);

  const update = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const max = track.scrollWidth - track.clientWidth;
    const total = max > 4 ? Math.ceil(track.scrollWidth / track.clientWidth - 0.05) : 1;
    setPages(total);
    setPage(max > 4 ? Math.round((track.scrollLeft / max) * (total - 1)) : 0);
    setCanPrev(track.scrollLeft > 4);
    setCanNext(track.scrollLeft < max - 4);
  }, []);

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

  const behavior = (): ScrollBehavior => (prefersReducedMotion() ? "auto" : "smooth");
  const step = (dir: 1 | -1) => {
    const track = trackRef.current;
    if (track) track.scrollBy({ left: dir * track.clientWidth * 0.85, behavior: behavior() });
  };
  const goTo = (p: number) => {
    const track = trackRef.current;
    if (!track) return;
    const max = track.scrollWidth - track.clientWidth;
    track.scrollTo({ left: pages > 1 ? (max * p) / (pages - 1) : 0, behavior: behavior() });
  };

  const arrow =
    "absolute top-[36%] z-30 hidden size-12 -translate-y-1/2 items-center justify-center rounded-full border border-brand-gold/60 bg-white/95 text-brand-black shadow-[0_8px_22px_-8px_rgba(23,23,23,0.3)] transition-[opacity,background-color,transform,translate,scale] duration-300 hover:bg-brand-ivory motion-safe:hover:scale-105 disabled:pointer-events-none disabled:opacity-0 sm:inline-flex " +
    FOCUS;

  return (
    <div role="region" aria-roledescription="carousel" aria-label="Luftansa Instagram Reels" className="relative" data-reels-carousel>
      <ul
        ref={trackRef}
        className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto [justify-content:safe_center] overscroll-x-contain px-4 pt-2 pb-4 [scrollbar-width:none] sm:mx-0 sm:scroll-px-1 sm:gap-5 sm:px-1 lg:gap-6 [&::-webkit-scrollbar]:hidden"
      >
        {reels.map((reel, i) => (
          <li
            key={reel.id}
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${reels.length}: ${reel.title}`}
            className={`w-[68%] max-w-[280px] shrink-0 snap-start min-[480px]:w-[44%] sm:w-[230px] lg:w-[250px] xl:w-[264px] ${revealClass(reveal)}`}
            style={reveal === "shown" ? { transitionDelay: `${Math.min(i, 6) * 80}ms` } : undefined}
          >
            <ReelCard reel={reel} />
          </li>
        ))}
      </ul>

      <button type="button" onClick={() => step(-1)} disabled={!canPrev} aria-label="Previous reels" className={`${arrow} -left-3 lg:-left-5`}>
        <ChevronLeft aria-hidden="true" className="size-5" strokeWidth={1.75} />
      </button>
      <button type="button" onClick={() => step(1)} disabled={!canNext} aria-label="Next reels" className={`${arrow} -right-3 lg:-right-5`}>
        <ChevronRight aria-hidden="true" className="size-5" strokeWidth={1.75} />
      </button>

      {pages > 1 ? (
        <div className="mt-6 flex items-center justify-center gap-1">
          {Array.from({ length: pages }, (_, p) => (
            <button
              key={p}
              type="button"
              onClick={() => goTo(p)}
              aria-label={`Show reels page ${p + 1} of ${pages}`}
              aria-current={p === page ? "true" : undefined}
              className={`group inline-flex size-6 items-center justify-center rounded-full ${FOCUS}`}
            >
              <span
                className={`block h-1.5 rounded-full transition-[width,background-color] duration-500 ease-out ${
                  p === page ? "w-6 bg-brand-black" : "w-1.5 bg-brand-gold/50 group-hover:bg-brand-gold"
                }`}
              />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

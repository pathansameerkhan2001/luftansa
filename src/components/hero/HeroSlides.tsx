"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ImgHTMLAttributes, type PointerEvent } from "react";
import type { HeroHeight } from "@/lib/cms/modules/hero-height";
import type { HeroTransition } from "@/lib/cms/modules/hero-slides";
import { HeroVideo } from "./HeroVideo";
import { HeroPreload } from "./hero-image";
import { HERO_BOX_HEIGHT, HERO_FIT_STYLE, HERO_FIT_VARS, heroHeightStyle } from "./hero-sizing";

/** Image attributes prepared on the server (next/image getImageProps): src, srcSet, sizes, loading, fetchPriority… */
export type HeroImgProps = ImgHTMLAttributes<HTMLImageElement> & { src: string };

/** Image shape (width ÷ height, when known) and a tiny blurred backdrop, with the screens it is shown on, for images that may not fill the box. */
interface SlideMedia {
  alt: string;
  position: string;
  videoSrc?: string;
  aspect?: number;
  backdrop?: HeroImgProps;
  backdropClass?: string;
}

export interface HeroSlideClient {
  id: string;
  /** The slide's height per kind of screen: its own override, or the global hero heights. */
  heights: HeroHeight;
  desktop: SlideMedia & { img: HeroImgProps };
  /** No `img` when phones show the desktop image (focal point may still differ). */
  mobile: SlideMedia & { img?: HeroImgProps };
  heading?: string;
  subtitle?: string;
  cta?: { label: string; href: string };
}

/** 1×1 transparent GIF: what a <picture> resolves to on the breakpoint where it is hidden (downloads nothing real). */
const BLANK = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const SWIPE_PX = 48;
/** Previous/Next buttons: a quiet ivory disc with a gold hairline (the CTA's palette), stacked at the left edge, vertically centred. */
const NAV_BUTTON =
  "inline-flex size-10 items-center justify-center rounded-full bg-brand-ivory/85 text-brand-black ring-1 ring-brand-gold/50 shadow-[0_8px_20px_-10px_rgba(23,23,23,0.45)] backdrop-blur-sm transition-[background-color,scale] duration-300 hover:bg-brand-ivory active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white motion-reduce:transition-none sm:size-11 lg:size-12";
const reducedQuery = "(prefers-reduced-motion: reduce)";
const subscribeReduced = (cb: () => void) => {
  const mq = window.matchMedia(reducedQuery);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

/** The universal fit (hero-sizing.ts) when the image shape is known; otherwise a plain cover of the box. */
const fit = (aspect: number | undefined, extra: CSSProperties = {}): CSSProperties =>
  aspect ? ({ ...HERO_FIT_STYLE, "--fa": aspect.toFixed(4), ...extra } as CSSProperties) : extra;

function Backdrop({ img, className }: { img: HeroImgProps; className: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- decorative backdrop, props from next/image getImageProps (server)
    <img {...img} alt="" aria-hidden="true" draggable={false} className={`pointer-events-none absolute inset-0 size-full scale-110 object-cover blur-2xl ${className}`} />
  );
}

function SlideImage({ img, alt, position, aspect, hideOn, phoneQuery, widerQuery }: { img: HeroImgProps; alt: string; position: string; aspect?: number; hideOn?: "phone" | "wider"; phoneQuery: string; widerQuery: string }) {
  // Fills the box around the focal point: within the safe trim limits on wider screens, fully on phones (hero-sizing.ts).
  const el = (
    // eslint-disable-next-line @next/next/no-img-element -- art-directed <picture> needs a plain <img> (props come from next/image getImageProps on the server)
    <img {...img} alt={alt} draggable={false} className={`absolute inset-0 size-full object-cover ${hideOn === "wider" ? HERO_FIT_VARS.coverOnPhones : HERO_FIT_VARS.bounded}`} style={fit(aspect, { objectPosition: position })} />
  );
  if (!hideOn) return el;
  // Art direction: on the other breakpoint this picture resolves to a blank GIF and is display:none,
  // so each device downloads and announces only the image it shows.
  return (
    <>
      {/* First slide only (fetchPriority high): preloaded for the screens that show it. */}
      <HeroPreload img={img} media={hideOn === "phone" ? widerQuery : phoneQuery} />
      <picture className={hideOn === "phone" ? "hidden sm:contents" : "contents sm:hidden"}>
        <source media={hideOn === "phone" ? phoneQuery : widerQuery} srcSet={BLANK} />
        {el}
      </picture>
    </>
  );
}

/**
 * Homepage hero with several slides (Admin → Hero Slides). Client Component;
 * images and text are prepared on the server (HeroSection).
 *
 * - Box height: the administrator's height per kind of screen (global, or a
 *   slide's own override), reserved by CSS. When every slide uses the same
 *   heights, changing slides never moves the page; a slide with its own
 *   heights eases the box to them (instantly with reduced motion). Every image
 *   fills the box around its own focal point within the safe trim limits.
 * - Loading: only the first slide is in the server HTML (the page's LCP image,
 *   high priority). The other slides' media are added once the page has
 *   loaded and the browser is idle, so they never compete with it. Videos:
 *   the visible slide's video plays; the next slide's video loads ahead
 *   (paused, once the page has loaded) so it is ready when reached; phones
 *   only ever get a mobile video, and nothing plays with reduced motion (HeroVideo).
 * - Autoplay (setting): pauses on hover, keyboard focus,
 *   while off-screen and while the tab is hidden; never with reduced motion.
 * - Controls: Previous/Next buttons stacked at the left edge, vertically
 *   centred (two or more slides only; no pagination). Visitors can also swipe
 *   on touch screens and use the Left/Right arrow keys while focus is inside
 *   the hero. Only keyboard focus pauses autoplay: a clicked or tapped button
 *   keeps focus, which must not stop the slideshow for good.
 * - Inactive slides are aria-hidden and inert (their links are not focusable);
 *   slide changes are announced politely only while not autoplaying.
 */
export function HeroSlides({
  slides,
  autoplay,
  intervalMs,
  transition,
  phoneMaxWidth,
}: {
  slides: readonly HeroSlideClient[];
  autoplay: boolean;
  intervalMs: number;
  transition: HeroTransition;
  phoneMaxWidth: number;
}) {
  const count = slides.length;
  const phoneQuery = `(max-width: ${phoneMaxWidth}px)`;
  const widerQuery = `(min-width: ${phoneMaxWidth + 1}px)`;
  const [active, setActive] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [previous, setPrevious] = useState<number | null>(null);
  const [hovering, setHovering] = useState(false);
  const [focusWithin, setFocusWithin] = useState(false);
  const [inView, setInView] = useState(true);
  const [pageVisible, setPageVisible] = useState(true);
  /** Media of slides 2+ are added after the page has loaded (never competing with the first image). */
  const [warm, setWarm] = useState(false);
  const reduced = useSyncExternalStore(subscribeReduced, () => window.matchMedia(reducedQuery).matches, () => true);
  const regionRef = useRef<HTMLElement>(null);
  const touch = useRef<{ x: number; y: number; id: number } | null>(null);

  const activeRef = useRef(0);
  const frame = useRef(0);
  /**
   * Shows slide `next`. The direction is applied first and the change one frame
   * later, so with the slide transition the incoming slide is already waiting
   * on the side it enters from.
   */
  const goTo = useCallback(
    (next: number, dir: 1 | -1) => {
      const target = ((next % count) + count) % count;
      const current = activeRef.current;
      if (target === current) return;
      activeRef.current = target;
      setDirection(dir);
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() => {
        frame.current = requestAnimationFrame(() => {
          setPrevious(current);
          setActive(target);
        });
      });
    },
    [count],
  );
  const step = useCallback((dir: 1 | -1) => goTo(activeRef.current + dir, dir), [goTo]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  // Warm up the other slides once the page has loaded (idle), or as soon as the visitor navigates.
  useEffect(() => {
    if (warm) return;
    const start = () => setWarm(true);
    const idle = () => (typeof window.requestIdleCallback === "function" ? window.requestIdleCallback(start, { timeout: 2500 }) : window.setTimeout(start, 300));
    if (document.readyState === "complete") idle();
    else window.addEventListener("load", idle, { once: true });
    return () => window.removeEventListener("load", idle);
  }, [warm]);
  useEffect(() => {
    if (active !== 0) setWarm(true);
  }, [active]);

  useEffect(() => {
    const region = regionRef.current;
    if (!region) return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.2 });
    io.observe(region);
    const onVisibility = () => setPageVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  const playing = autoplay && count > 1 && !reduced;
  const running = playing && !hovering && !focusWithin && inView && pageVisible;
  useEffect(() => {
    if (!running) return;
    const id = window.setTimeout(() => step(1), intervalMs);
    return () => window.clearTimeout(id);
  }, [running, active, intervalMs, step]);

  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") touch.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  const onPointerUp = (e: PointerEvent) => {
    const t = touch.current;
    touch.current = null;
    if (!t || t.id !== e.pointerId || count < 2) return;
    const dx = e.clientX - t.x;
    if (Math.abs(dx) >= SWIPE_PX && Math.abs(dx) > Math.abs(e.clientY - t.y)) step(dx < 0 ? 1 : -1);
  };

  // Same box as the Hero Section (hero-sizing.ts HERO_BOX_HEIGHT), at the shown slide's heights.
  const boxStyle = heroHeightStyle(slides[active]?.heights ?? slides[0].heights) as CSSProperties;
  const heightsVary = slides.some((s) => s.heights.desktop !== slides[0].heights.desktop || s.heights.tablet !== slides[0].heights.tablet || s.heights.mobile !== slides[0].heights.mobile);
  const animate = !reduced;
  const hasControls = count > 1;

  return (
    <section
      ref={regionRef}
      aria-roledescription="carousel"
      aria-label="Featured"
      className="relative w-full bg-brand-cream"
      data-hero="slides"
      data-hero-transition={transition}
      data-hero-autoplay={running ? "running" : "paused"}
      onPointerEnter={(e) => e.pointerType === "mouse" && setHovering(true)}
      onPointerLeave={(e) => e.pointerType === "mouse" && setHovering(false)}
      onFocus={(e) => setFocusWithin((e.target as HTMLElement).matches(":focus-visible"))}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocusWithin(false);
      }}
      onKeyDown={(e) => {
        if (count > 1 && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
          e.preventDefault();
          step(e.key === "ArrowRight" ? 1 : -1);
        }
      }}
    >
      <div className="@container relative w-full overflow-hidden">
        <div
          className={`relative w-full touch-pan-y select-none [container-type:size] ${HERO_BOX_HEIGHT} ${heightsVary && animate ? "transition-[height] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]" : ""}`}
          style={boxStyle}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={() => (touch.current = null)}
          aria-live={running ? "off" : "polite"}
          data-hero-box
        >
          {slides.map((slide, i) => {
            const isActive = i === active;
            const isLeaving = i === previous && !isActive;
            const isNext = count > 1 && i === (active + 1) % count && !isActive;
            const render = i === 0 || warm;
            // Fade: stacked, opacity. Slide: the incoming slide enters from the side it was asked for; the leaving one exits the other way.
            let layer: string;
            if (transition === "slide") {
              const x = isActive ? "translate-x-0" : isLeaving ? (direction === 1 ? "-translate-x-full" : "translate-x-full") : direction === 1 ? "translate-x-full" : "-translate-x-full";
              layer = `${x} ${isActive || isLeaving ? (animate ? "transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]" : "") : "invisible"}`;
            } else {
              layer = `${isActive ? "opacity-100" : "opacity-0"} ${animate ? "transition-opacity duration-[900ms] ease-in-out" : ""} ${isActive || isLeaving ? "" : "invisible"}`;
            }
            const headingId = `hero-slide-${slide.id}-heading`;
            const internal = slide.cta?.href.startsWith("/");
            const sameImage = !slide.mobile.img;
            return (
              <div
                key={slide.id}
                role="group"
                aria-roledescription="slide"
                aria-label={`${i + 1} of ${count}`}
                aria-hidden={isActive ? undefined : true}
                inert={!isActive}
                className={`absolute inset-0 ${layer} ${isActive ? "z-[2]" : isLeaving ? "z-[1]" : "z-0"}`}
                onTransitionEnd={(e) => e.target === e.currentTarget && isLeaving && setPrevious(null)}
                data-hero-slide={i}
                data-active={isActive ? "true" : undefined}
              >
                {render ? (
                  <>
                    {/* Blurred fill, only on the screens where this slide's image may not fill the box. */}
                    {slide.desktop.backdrop && slide.desktop.backdropClass ? <Backdrop img={slide.desktop.backdrop} className={slide.desktop.backdropClass} /> : null}
                    {sameImage ? (
                      <div className="absolute inset-0 [&_img]:[object-position:var(--pos-m)] sm:[&_img]:[object-position:var(--pos-d)]" style={{ "--pos-m": slide.mobile.position, "--pos-d": slide.desktop.position } as CSSProperties}>
                        {/* eslint-disable-next-line @next/next/no-img-element -- props from next/image getImageProps (server) */}
                        <img {...slide.desktop.img} alt={slide.desktop.alt} draggable={false} className={`absolute inset-0 size-full object-cover ${HERO_FIT_VARS.coverOnPhones}`} style={fit(slide.desktop.aspect)} />
                      </div>
                    ) : (
                      <>
                        <SlideImage img={slide.desktop.img} alt={slide.desktop.alt} position={slide.desktop.position} aspect={slide.desktop.aspect} hideOn="phone" phoneQuery={phoneQuery} widerQuery={widerQuery} />
                        <SlideImage img={slide.mobile.img!} alt={slide.mobile.alt} position={slide.mobile.position} aspect={slide.mobile.aspect} hideOn="wider" phoneQuery={phoneQuery} widerQuery={widerQuery} />
                      </>
                    )}
                  </>
                ) : null}

                {/* The shown slide's video, the next slide's (loading ahead, paused, so it is ready when reached) and the leaving one's (through the fade). */}
                {render && (isActive || isLeaving || isNext) && (slide.desktop.videoSrc || slide.mobile.videoSrc) ? (
                  <HeroVideo
                    desktopSrc={slide.desktop.videoSrc}
                    mobileSrc={slide.mobile.videoSrc}
                    desktopPosition={slide.desktop.position}
                    mobilePosition={slide.mobile.position}
                    active={isActive}
                  />
                ) : null}

                {slide.heading || slide.subtitle || slide.cta ? (
                  <>
                    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-t from-black/65 via-black/20 to-transparent sm:bg-gradient-to-r sm:from-black/60 sm:via-black/25" />
                    {/* Phones: the text sits near the bottom edge (the Previous/Next buttons are at the left, vertically centred). */}
                    <div className="absolute inset-x-0 bottom-0 z-10 pb-8 sm:inset-y-0 sm:flex sm:items-center sm:pb-0">
                      {/* With the Previous/Next buttons, the text keeps clear of them until the page margin is wide enough. */}
                      <div className={`mx-auto w-full max-w-7xl ${hasControls ? "pr-5 pl-16 sm:pr-8 sm:pl-24 lg:pr-10 min-[1440px]:pl-10" : "px-5 sm:px-8 lg:px-10"}`}>
                        <div className="max-w-xl text-white" {...(slide.heading ? { "aria-labelledby": headingId } : {})}>
                          {/* h2: the homepage keeps one stable h1 (src/app/page.tsx). */}
                          {slide.heading ? (
                            <h2 id={headingId} className="font-serif text-[28px] leading-[1.06] font-semibold text-balance sm:text-[44px] lg:text-[60px]">
                              {slide.heading}
                            </h2>
                          ) : null}
                          {slide.subtitle ? <p className="mt-2.5 max-w-md text-[14px] leading-relaxed text-white/85 sm:mt-4 sm:text-[17px]">{slide.subtitle}</p> : null}
                          {slide.cta ? (
                            <Link
                              href={slide.cta.href}
                              {...(internal ? {} : { target: "_blank", rel: "noopener noreferrer" })}
                              draggable={false}
                              className="group mt-4 inline-flex h-11 items-center gap-2.5 rounded-full bg-brand-ivory px-6 text-[12.5px] font-semibold tracking-[0.16em] text-brand-black uppercase ring-1 ring-brand-gold/60 transition-[background-color,color,scale] duration-300 hover:bg-brand-gold active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:mt-7 sm:h-12 sm:px-7"
                            >
                              {slide.cta.label}
                              <ArrowRight aria-hidden="true" className="size-4 transition-transform duration-300 group-hover:translate-x-1 motion-reduce:transition-none" strokeWidth={1.75} />
                              {internal ? null : <span className="sr-only"> (opens in a new tab)</span>}
                            </Link>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </>
                ) : null}
              </div>
            );
          })}
        </div>
        {hasControls ? (
          <div className="absolute top-1/2 left-3 z-20 flex -translate-y-1/2 flex-col gap-2.5 sm:left-6 sm:gap-3 lg:left-8" data-hero-controls>
            <button type="button" onClick={() => step(-1)} aria-label="Previous slide" className={NAV_BUTTON} data-hero-prev>
              <ArrowLeft aria-hidden="true" className="size-4 sm:size-[18px]" strokeWidth={1.75} />
            </button>
            <button type="button" onClick={() => step(1)} aria-label="Next slide" className={NAV_BUTTON} data-hero-next>
              <ArrowRight aria-hidden="true" className="size-4 sm:size-[18px]" strokeWidth={1.75} />
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}

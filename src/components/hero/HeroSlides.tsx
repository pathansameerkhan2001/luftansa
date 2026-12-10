"use client";

import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ImgHTMLAttributes, type PointerEvent } from "react";
import type { HeroTransition } from "@/lib/cms/modules/hero-slides";
import { HeroVideo } from "./HeroVideo";
import { HeroPreload } from "./hero-image";
import { HERO_BOX_HEIGHT, HERO_FIT_STYLE, HERO_FIT_VARS } from "./hero-sizing";

/** Image attributes prepared on the server (next/image getImageProps): src, srcSet, sizes, loading, fetchPriority… */
export type HeroImgProps = ImgHTMLAttributes<HTMLImageElement> & { src: string };

/** Image shape (width ÷ height, when known) and a tiny blurred backdrop for slides that may not fill the box. */
interface SlideMedia {
  alt: string;
  position: string;
  videoSrc?: string;
  aspect?: number;
  backdrop?: HeroImgProps;
}

export interface HeroSlideClient {
  id: string;
  desktop: SlideMedia & { img: HeroImgProps };
  /** No `img` when phones show the desktop image (focal point may still differ). */
  mobile: SlideMedia & { img?: HeroImgProps };
  /** Where the backdrop is shown (the image may leave space in the box there). */
  backdropOn?: { phone: boolean; wider: boolean };
  heading?: string;
  subtitle?: string;
  cta?: { label: string; href: string };
}

/** 1×1 transparent GIF: what a <picture> resolves to on the breakpoint where it is hidden (downloads nothing real). */
const BLANK = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const SWIPE_PX = 48;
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
  // A dedicated mobile image ("wider" hidden) is shown whole; the desktop image fills the box within the trim limits.
  const el = (
    // eslint-disable-next-line @next/next/no-img-element -- art-directed <picture> needs a plain <img> (props come from next/image getImageProps on the server)
    <img {...img} alt={alt} draggable={false} className="absolute inset-0 size-full object-cover" style={fit(aspect, { objectPosition: position })} />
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
 * - Fixed box (shape from the first slide's images), so changing slides never
 *   shifts the page. Every image fills it around its own focal point.
 * - Loading: only the first slide is in the server HTML (the page's LCP image,
 *   high priority). The other slides' media are added once the page has
 *   loaded and the browser is idle, so they never compete with it. Videos:
 *   only the visible slide's video is mounted, phones only ever get a mobile
 *   video, and nothing plays with reduced motion (HeroVideo).
 * - Autoplay (setting): pauses on hover, keyboard focus, the Pause button,
 *   while off-screen and while the tab is hidden; never with reduced motion.
 * - Controls: previous/next, one button per slide, Pause/Play (WCAG 2.2.2),
 *   Left/Right arrow keys, and swipe on touch screens.
 * - Inactive slides are aria-hidden and inert (their links are not focusable);
 *   slide changes are announced politely only while not autoplaying.
 */
export function HeroSlides({
  slides,
  autoplay,
  intervalMs,
  transition,
  box,
  phoneMaxWidth,
}: {
  slides: readonly HeroSlideClient[];
  autoplay: boolean;
  intervalMs: number;
  transition: HeroTransition;
  /** Box shape (width ÷ height) for phones and wider screens; null = the fixed default boxes. */
  box: { mobile: number; desktop: number } | null;
  phoneMaxWidth: number;
}) {
  const count = slides.length;
  const phoneQuery = `(max-width: ${phoneMaxWidth}px)`;
  const widerQuery = `(min-width: ${phoneMaxWidth + 1}px)`;
  const [active, setActive] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [previous, setPrevious] = useState<number | null>(null);
  const [userPaused, setUserPaused] = useState(false);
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

  const playing = autoplay && count > 1 && !reduced && !userPaused;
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

  // Same box rules as the Hero Section (hero-sizing.ts HERO_BOX_HEIGHT), from the first slide's image shapes.
  const boxStyle = box ? ({ "--hero-tp": box.mobile.toFixed(4), "--hero-t": box.desktop.toFixed(4) } as CSSProperties) : undefined;
  const boxClass = box ? HERO_BOX_HEIGHT : "aspect-square sm:aspect-[3/2] lg:aspect-auto lg:h-[clamp(600px,calc(100svh-9.25rem),1040px)]";
  const animate = !reduced;
  const showVideoPaused = userPaused;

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
      onFocus={() => setFocusWithin(true)}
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
          className={`relative w-full touch-pan-y select-none [container-type:size] ${boxClass}`}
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
                    {/* Blurred fill, only where this slide's image may not fill the shared box (its shape differs from the first slide's). */}
                    {slide.desktop.backdrop ? (
                      <Backdrop img={slide.desktop.backdrop} className={sameImage ? `${slide.backdropOn?.phone ? "block" : "hidden"} ${slide.backdropOn?.wider ? "sm:block" : "sm:hidden"}` : "hidden sm:block"} />
                    ) : null}
                    {slide.mobile.backdrop ? <Backdrop img={slide.mobile.backdrop} className="sm:hidden" /> : null}
                    {sameImage ? (
                      <div className={`absolute inset-0 ${HERO_FIT_VARS.cover} [&_img]:[object-position:var(--pos-m)] sm:[&_img]:[object-position:var(--pos-d)]`} style={{ "--pos-m": slide.mobile.position, "--pos-d": slide.desktop.position } as CSSProperties}>
                        {/* eslint-disable-next-line @next/next/no-img-element -- props from next/image getImageProps (server) */}
                        <img {...slide.desktop.img} alt={slide.desktop.alt} draggable={false} className="absolute inset-0 size-full object-cover" style={fit(slide.desktop.aspect)} />
                      </div>
                    ) : (
                      <>
                        <div className={`contents ${HERO_FIT_VARS.cover}`}>
                          <SlideImage img={slide.desktop.img} alt={slide.desktop.alt} position={slide.desktop.position} aspect={slide.desktop.aspect} hideOn="phone" phoneQuery={phoneQuery} widerQuery={widerQuery} />
                        </div>
                        <div className={`contents ${HERO_FIT_VARS.whole}`}>
                          <SlideImage img={slide.mobile.img!} alt={slide.mobile.alt} position={slide.mobile.position} aspect={slide.mobile.aspect} hideOn="wider" phoneQuery={phoneQuery} widerQuery={widerQuery} />
                        </div>
                      </>
                    )}
                  </>
                ) : null}

                {isActive && render && (slide.desktop.videoSrc || slide.mobile.videoSrc) ? (
                  <HeroVideo
                    desktopSrc={slide.desktop.videoSrc}
                    mobileSrc={slide.mobile.videoSrc}
                    desktopPosition={slide.desktop.position}
                    mobilePosition={slide.mobile.position}
                    paused={showVideoPaused}
                    showControl={count < 2}
                  />
                ) : null}

                {slide.heading || slide.subtitle || slide.cta ? (
                  <>
                    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-t from-black/65 via-black/20 to-transparent sm:bg-gradient-to-r sm:from-black/60 sm:via-black/25" />
                    <div className="absolute inset-x-0 bottom-0 z-10 pb-16 sm:inset-y-0 sm:flex sm:items-center sm:pb-0">
                      <div className="mx-auto w-full max-w-7xl px-5 sm:px-8 lg:px-10">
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

        {count > 1 ? (
          <div className="absolute inset-x-0 bottom-3 z-20 flex items-center justify-center gap-2 px-3 sm:bottom-5 sm:gap-3" data-hero-controls>
            <button type="button" onClick={() => step(-1)} aria-label="Previous slide" className={CONTROL}>
              <ChevronLeft aria-hidden="true" className="size-5" strokeWidth={2} />
            </button>
            <ul className="flex items-center rounded-full bg-black/25 px-1.5 backdrop-blur-sm">
              {slides.map((s, i) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => goTo(i, i > active ? 1 : -1)}
                    aria-label={`Show slide ${i + 1} of ${count}`}
                    aria-current={i === active ? "true" : undefined}
                    className="group/dot inline-flex size-8 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-white"
                  >
                    <span aria-hidden="true" className={`block h-2 rounded-full transition-[width,background-color] duration-300 motion-reduce:transition-none ${i === active ? "w-6 bg-brand-ivory" : "w-2 bg-white/55 group-hover/dot:bg-white/85"}`} />
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" onClick={() => step(1)} aria-label="Next slide" className={CONTROL}>
              <ChevronRight aria-hidden="true" className="size-5" strokeWidth={2} />
            </button>
            {autoplay || slides.some((s) => s.desktop.videoSrc || s.mobile.videoSrc) ? (
              // Hidden by CSS for reduced motion (nothing moves then): no change after hydration.
              <button type="button" onClick={() => setUserPaused((p) => !p)} aria-label={userPaused ? "Play hero slideshow" : "Pause hero slideshow"} className={`${CONTROL} motion-reduce:hidden`} data-hero-toggle>
                {userPaused ? <Play aria-hidden="true" className="size-4" /> : <Pause aria-hidden="true" className="size-4" />}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}

const CONTROL =
  "inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-white/85 text-brand-black ring-1 ring-brand-gold/40 backdrop-blur transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:size-11";

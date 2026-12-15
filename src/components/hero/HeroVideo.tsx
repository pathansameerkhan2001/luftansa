"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type SyntheticEvent } from "react";
// Not "@/lib/cms/fields": that module builds zod schemas and would ship zod to the browser.
import { MOBILE_MAX_WIDTH_PX, MOBILE_MEDIA_QUERY } from "@/lib/cms/breakpoints";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const MOTION_OK = "(prefers-reduced-motion: no-preference)";
/** Which <source> each kind of screen may use: never with reduced motion, so nothing is downloaded then. */
export const HERO_VIDEO_MEDIA = {
  mobile: `(max-width: ${MOBILE_MAX_WIDTH_PX}px) and ${MOTION_OK}`,
  desktop: `(min-width: ${MOBILE_MAX_WIDTH_PX + 1}px) and ${MOTION_OK}`,
} as const;

function useMediaQuery(query: string): boolean | null {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    // Server and hydration: unknown (the server HTML leaves the choice to the browser's <source media>).
    () => null,
  );
}

const sameUrl = (a: string, b: string) => {
  try {
    return new URL(a, window.location.href).href === new URL(b, window.location.href).href;
  } catch {
    return a === b;
  }
};

/**
 * Optional muted background video over the hero image.
 *
 * - In the server HTML, so the browser starts downloading it while the page is
 *   still loading (not after the JavaScript has loaded and run). Muted, inline
 *   and autoplaying, which every browser's autoplay policy allows.
 * - The browser picks the source by screen width (<source media>), so a phone
 *   never downloads the desktop video (and gets no video when none is set for
 *   it); with reduced motion no source matches and nothing is downloaded.
 *   Browsers that ignore <source media>, and screens that cross the phone
 *   breakpoint later, are corrected once the page is interactive.
 * - The image underneath (the poster) stays visible until the video is actually
 *   playing, and remains if autoplay is blocked or the video fails: no blank
 *   hero and no layout shift.
 * - It only plays while on screen: scrolled past, it is paused (no decoding
 *   work below the fold) and resumes when the visitor scrolls back.
 * - `active` (Hero Slides): a slide's video can be mounted before its slide is
 *   shown, so it is already loaded when the slideshow reaches it; it plays
 *   only while its slide is the active one.
 * - A <source> whose media query does not match fires "error" as the browser
 *   skips it (HTML spec), and React passes that event on to the <video>'s
 *   onError. So the <video> has no onError in this mode, and a source error
 *   counts as a failure only when that source was the one for this screen.
 */
export function HeroVideo({
  desktopSrc,
  mobileSrc,
  desktopPosition,
  mobilePosition,
  active = true,
}: {
  desktopSrc?: string;
  mobileSrc?: string;
  desktopPosition: string;
  mobilePosition: string;
  /** Hero Slides: whether this video's slide is the one shown. Default: always. */
  active?: boolean;
}) {
  const isMobile = useMediaQuery(MOBILE_MEDIA_QUERY);
  const reducedMotion = useMediaQuery(REDUCED_MOTION);
  /** "sources": the server-rendered element (browser's choice). "explicit": one src set here, after a correction. */
  const [mode, setMode] = useState<"sources" | "explicit">("sources");
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [onScreen, setOnScreen] = useState(true);
  const videoEl = useRef<HTMLVideoElement | null>(null);
  const shouldPlay = active && onScreen;

  const known = isMobile !== null && reducedMotion !== null;
  const switchToExplicit = () => {
    setPlaying(false);
    setMode("explicit");
  };
  const expected = known && !reducedMotion ? (isMobile ? mobileSrc : desktopSrc) : undefined;

  // Once interactive: did the browser pick the source this screen should play? If not, set it explicitly.
  useEffect(() => {
    const el = videoEl.current;
    if (!known || mode !== "sources" || !el) return;
    const picked = el.currentSrc;
    if ((expected && picked && !sameUrl(picked, expected)) || (!expected && picked)) switchToExplicit();
    // A frame painted before hydration: show it.
    if (!el.paused && el.readyState >= 2) setPlaying(true);
  }, [known, expected, mode]);

  // A screen that crosses the phone breakpoint later gets the other video (as before).
  const firstExpected = useRef<string | undefined | null>(null);
  useEffect(() => {
    if (!known) return;
    if (firstExpected.current === null) firstExpected.current = expected;
    else if (firstExpected.current !== expected) {
      firstExpected.current = expected;
      switchToExplicit();
    }
  }, [known, expected]);

  const hasVideo = Boolean(desktopSrc || mobileSrc);
  useEffect(() => {
    const el = videoEl.current;
    if (!hasVideo || !el || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, [hasVideo, mode, expected]);

  // Play only while wanted (active slide, on screen); otherwise pause, keeping the downloaded data.
  useEffect(() => {
    const el = videoEl.current;
    if (!el) return;
    if (!shouldPlay) {
      if (!el.paused) el.pause();
    } else if (el.paused && el.readyState >= 2) {
      void el.play().catch(() => undefined);
    }
  }, [shouldPlay, mode, failed]);

  if (!hasVideo || failed || reducedMotion === true) return null;
  if (mode === "explicit" && !expected) return null;

  const common = {
    ref: videoEl,
    autoPlay: active,
    muted: true,
    loop: true,
    playsInline: true,
    preload: "auto",
    disablePictureInPicture: true,
    disableRemotePlayback: true,
    "aria-hidden": true,
    tabIndex: -1,
    // Shown only once frames are actually playing: if autoplay is blocked, the poster image stays.
    onPlaying: () => setPlaying(true),
    // Ready while its slide is shown (or it loaded before the slide was reached): start now.
    onCanPlay: (e: SyntheticEvent<HTMLVideoElement>) => {
      const el = e.currentTarget;
      if (shouldPlay && el.paused) void el.play().catch(() => undefined);
      else if (!shouldPlay && !el.paused) el.pause();
    },
    className: `absolute inset-0 size-full object-cover [object-position:var(--hv-pos-m)] sm:[object-position:var(--hv-pos-d)] transition-opacity duration-700 motion-reduce:transition-none ${playing ? "opacity-100" : "opacity-0"}`,
    style: { "--hv-pos-m": mobilePosition, "--hv-pos-d": desktopPosition } as CSSProperties,
  } as const;

  if (mode === "explicit") {
    // One src: an error here is the video failing (keep the poster).
    return <video key={expected} {...common} src={expected} onError={() => setFailed(true)} data-hero-video={isMobile ? "mobile" : "desktop"} />;
  }
  // A skipped (non-matching) <source> fires "error" too: only the source for this screen failing counts.
  const onSourceError = (e: SyntheticEvent<HTMLSourceElement>) => {
    e.stopPropagation();
    if (window.matchMedia(e.currentTarget.media).matches) setFailed(true);
  };
  return (
    <video key="sources" {...common} data-hero-video="auto">
      {mobileSrc ? <source src={mobileSrc} media={HERO_VIDEO_MEDIA.mobile} type={mobileSrc.endsWith(".webm") ? "video/webm" : "video/mp4"} onError={onSourceError} /> : null}
      {desktopSrc ? <source src={desktopSrc} media={HERO_VIDEO_MEDIA.desktop} type={desktopSrc.endsWith(".webm") ? "video/webm" : "video/mp4"} onError={onSourceError} /> : null}
    </video>
  );
}

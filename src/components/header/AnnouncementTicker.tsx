"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FocusEvent } from "react";
import type { AnnouncementMessageView } from "@/lib/cms/modules/announcement-bar";
import { AnnouncementMessageItem } from "./AnnouncementMessage";
import { TICKER_SPEED_PX_PER_S, tickerRepeats } from "./ticker";

/**
 * "Ticker" display of the announcement bar: a continuous, seamless loop.
 *
 * - Motion: one CSS transform animation (compositor only, no per-frame
 *   JavaScript) over two identical halves, moving by exactly one half per
 *   cycle, so the loop never jumps. Speed is constant whatever the text length.
 * - Light DOM: the server renders the messages once per half; on the client
 *   the group is repeated only as often as the visible width needs, and the
 *   motion starts once that is measured (static text until then).
 * - Pauses on hover, on keyboard focus, with the Pause button (WCAG 2.2.2),
 *   while the bar is scrolled out of view and while the tab is hidden.
 * - Accessibility: only the first set of messages is announced and focusable;
 *   the repeats are aria-hidden and not focusable. A focused link is brought
 *   into view (the loop pauses while it has focus).
 * - Reduced motion: no animation; the first set of messages is shown as a
 *   static, centred list that wraps on narrow screens (repeats, the second
 *   half and the Pause button are hidden).
 * - Fixed one-line height while moving, so it causes no layout shift.
 */
export function AnnouncementTicker({ messages }: { messages: readonly AnnouncementMessageView[] }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const [repeats, setRepeats] = useState(1);
  const [duration, setDuration] = useState(0);
  const [userPaused, setUserPaused] = useState(false);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [offscreen, setOffscreen] = useState(false);

  // Fill the visible width (repeats), then run at constant speed: one cycle = one half / TICKER_SPEED_PX_PER_S.
  useLayoutEffect(() => {
    const view = viewRef.current;
    const track = trackRef.current;
    if (!view || !track) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      const half = track.firstElementChild as HTMLElement | null;
      const viewPx = view.clientWidth;
      if (reduce.matches || !half || viewPx === 0) return; // static, or not displayed (other device's bar)
      const current = Number(half.dataset.repeats) || 1;
      const next = tickerRepeats(half.offsetWidth / current, viewPx);
      if (next !== current) {
        setRepeats(next); // the track resizes and this runs again
        return;
      }
      setDuration(Math.round((half.offsetWidth / TICKER_SPEED_PX_PER_S) * 10) / 10);
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(view);
    ro.observe(track);
    reduce.addEventListener("change", sync);
    return () => {
      ro.disconnect();
      reduce.removeEventListener("change", sync);
    };
  }, []);

  // Out of view: pause (no compositing work while the visitor reads the page).
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const io = new IntersectionObserver(([e]) => setOffscreen(!e.isIntersecting));
    io.observe(view);
    return () => io.disconnect();
  }, []);

  const paused = userPaused || hover || focus || offscreen;

  /** Keyboard focus on a link outside the visible strip: move the loop so it is in view. */
  const onFocus = (e: FocusEvent<HTMLDivElement>) => {
    setFocus(true);
    const view = viewRef.current;
    const track = trackRef.current;
    const el = e.target as HTMLElement;
    if (!view || !track || !duration || !el.matches(":focus-visible")) return;
    const anim = track.getAnimations()[0];
    const box = el.getBoundingClientRect();
    const frame = view.getBoundingClientRect();
    if (!anim || (box.left >= frame.left && box.right <= frame.right - 40)) return;
    const half = track.scrollWidth / 2;
    const total = duration * 1000;
    const shiftPx = box.left - (frame.left + 24);
    const now = Number(anim.currentTime ?? 0);
    anim.currentTime = (((now + (shiftPx / half) * total) % total) + total) % total;
  };

  const group = (copy: number) =>
    Array.from({ length: repeats }, (_, r) =>
      messages.map((m) => {
        const primary = copy === 0 && r === 0;
        return (
          <li key={`${copy}-${r}-${m.id}`} className={primary ? "shrink-0 motion-reduce:shrink" : "shrink-0 motion-reduce:hidden"} aria-hidden={primary ? undefined : true}>
            <AnnouncementMessageItem
              message={m}
              focusable={primary}
              className={primary ? "whitespace-nowrap motion-reduce:flex-wrap motion-reduce:justify-center motion-reduce:gap-y-0.5 motion-reduce:whitespace-normal" : "whitespace-nowrap"}
            />
          </li>
        );
      }),
    );

  return (
    <div
      data-ticker="loop"
      className="relative flex h-9 items-center motion-reduce:h-auto motion-reduce:min-h-9 lg:h-10 motion-reduce:lg:min-h-10"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <div
        ref={viewRef}
        className="h-full min-w-0 flex-1 overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_6%,#000_92%,transparent)] sm:[mask-image:linear-gradient(90deg,transparent,#000_3%,#000_97%,transparent)] motion-reduce:py-2 motion-reduce:[mask-image:none]"
        onFocus={onFocus}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocus(false);
        }}
      >
        <div
          ref={trackRef}
          className="ticker-track flex h-full w-max items-center text-[11px] tracking-[0.08em] motion-reduce:w-full sm:text-xs sm:tracking-[0.12em]"
          style={duration ? ({ "--ticker-duration": `${duration}s` } as CSSProperties) : undefined}
          data-ready={duration ? "" : undefined}
          data-paused={paused ? "true" : undefined}
          data-ticker-track
        >
          {[0, 1].map((copy) => (
            <ul
              key={copy}
              className={
                copy === 0
                  ? "flex shrink-0 items-center gap-14 pr-14 motion-reduce:w-full motion-reduce:shrink motion-reduce:flex-wrap motion-reduce:justify-center motion-reduce:gap-x-10 motion-reduce:gap-y-1 motion-reduce:px-4 motion-reduce:text-center"
                  : "flex shrink-0 items-center gap-14 pr-14 motion-reduce:hidden"
              }
              data-repeats={repeats}
              aria-hidden={copy === 1 ? true : undefined}
            >
              {group(copy)}
            </ul>
          ))}
        </div>
      </div>
      <button
        type="button"
        onClick={() => setUserPaused((p) => !p)}
        aria-label={userPaused ? "Play announcements" : "Pause announcements"}
        className="mx-1.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full text-white/75 ring-1 ring-white/25 transition-colors hover:text-brand-gold hover:ring-brand-gold/60 focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-brand-gold motion-reduce:hidden sm:mx-3"
        data-ticker-toggle
      >
        {userPaused ? <Play aria-hidden="true" className="size-3" strokeWidth={1.75} /> : <Pause aria-hidden="true" className="size-3" strokeWidth={1.75} />}
      </button>
    </div>
  );
}

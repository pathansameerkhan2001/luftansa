/**
 * Announcement ticker sizing (pure, no JSX): shared by AnnouncementTicker and its tests.
 */

/** Scrolling speed (px per second): slow and calm. */
export const TICKER_SPEED_PX_PER_S = 42;
/** Upper bound on repeats (very short message, very wide screen). */
export const TICKER_MAX_REPEATS = 12;

/**
 * How often the message group repeats inside one half of the loop: just enough
 * for one half to cover the visible strip (so the loop never shows a gap), and
 * no more, to keep the header DOM small. Measured on the client; the server
 * renders one group.
 */
export function tickerRepeats(groupPx: number, viewPx: number): number {
  if (!(groupPx > 0) || !(viewPx > 0)) return 1;
  return Math.min(TICKER_MAX_REPEATS, Math.max(1, Math.ceil(viewPx / groupPx)));
}

import type { AnnouncementMessageView } from "@/lib/cms/modules/announcement-bar";
import { AnnouncementMessageItem } from "./AnnouncementMessage";

/**
 * "Ticker" display of the announcement bar: every running message, static and
 * centred. Long text wraps onto a second line on narrow phones (never cut off,
 * never scrolled sideways), exactly like the single-message static bar.
 * Nothing moves: no marquee, no client JavaScript. The CMS "ticker" setting
 * keeps working; it now means "show all messages" rather than "scroll them".
 * Server-rendered at its final size, so it causes no layout shift.
 */
export function AnnouncementTicker({ messages }: { messages: readonly AnnouncementMessageView[] }) {
  return (
    <ul
      className="flex min-h-9 flex-wrap items-center justify-center gap-x-10 gap-y-1 px-4 py-2 text-center text-[11px] tracking-[0.08em] sm:text-xs sm:tracking-[0.12em] lg:min-h-10"
      data-ticker="static"
    >
      {messages.map((m) => (
        <li key={m.id}>
          <AnnouncementMessageItem message={m} className="flex-wrap justify-center gap-y-0.5" />
        </li>
      ))}
    </ul>
  );
}

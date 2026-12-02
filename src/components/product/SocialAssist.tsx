import type { ReactNode } from "react";
import { InstagramGlyph } from "@/components/reels/InstagramGlyph";

/** Generic chat-bubble-with-handset glyph (not a brand logo), labelling the WhatsApp link. */
export function WhatsAppGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M3.6 20.4 4.9 16.6A8.6 8.6 0 1 1 7.6 19.2Z" strokeWidth="1.6" />
      <path
        d="M9.3 8.2c.2-.4.6-.5.9-.5h.4c.2 0 .4.1.5.4l.6 1.4c.1.2 0 .5-.1.7l-.5.6c.6 1.1 1.4 1.9 2.5 2.5l.6-.5c.2-.2.5-.2.7-.1l1.4.6c.3.1.4.3.4.5v.4c0 .3-.1.7-.5.9-.5.3-1.2.5-1.9.3-2.2-.6-4.1-2.5-4.7-4.7-.2-.7 0-1.4.3-1.9Z"
        fill="currentColor"
        stroke="none"
      />
    </svg>
  );
}

export interface SocialAssistLinks {
  /** wa.me link to the confirmed store number (always present). */
  whatsapp: string;
  /** Confirmed Instagram profile; undefined hides the Instagram button. */
  instagram?: string;
}

interface Item {
  key: string;
  href: string;
  /** Visible tooltip / button text. */
  label: string;
  /** Accessible name (includes the new-tab hint). */
  ariaLabel: string;
  icon: ReactNode;
}

function items({ whatsapp, instagram }: SocialAssistLinks, iconClass: string): Item[] {
  const list: Item[] = [
    {
      key: "whatsapp",
      href: whatsapp,
      label: "Fragrance help on WhatsApp",
      ariaLabel: "Ask about fragrances on WhatsApp (opens in a new tab)",
      icon: <WhatsAppGlyph className={iconClass} />,
    },
  ];
  if (instagram) {
    list.push({
      key: "instagram",
      href: instagram,
      label: "Follow us on Instagram",
      ariaLabel: "Luftansa on Instagram (opens in a new tab)",
      icon: <InstagramGlyph mono className={iconClass} />,
    });
  }
  return list;
}

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-brand-gold";
const CIRCLE =
  "inline-flex items-center justify-center rounded-full bg-brand-ivory/95 text-brand-black ring-1 ring-brand-gold/45 shadow-[0_10px_24px_-14px_rgba(60,45,20,0.55)] transition-[background-color,color,transform,box-shadow,translate,scale] duration-300 ease-out hover:-translate-y-0.5 hover:bg-brand-black hover:text-brand-ivory hover:shadow-[0_14px_28px_-14px_rgba(23,23,23,0.6)] focus-visible:bg-brand-black focus-visible:text-brand-ivory motion-reduce:transition-none motion-reduce:hover:translate-y-0";

/**
 * Floating social panel on the right edge of the product page. Shown only on
 * wide screens (≥1400px), where the page's side gutter is wide enough that the
 * panel never covers the gallery, the purchase controls or the header. Smaller
 * screens get the same links inline (SocialAssistInline) instead of a floating
 * element, so nothing overlaps the sticky mobile purchase bar.
 */
export function SocialPanel(links: SocialAssistLinks) {
  const list = items(links, "size-[19px]");
  return (
    <aside aria-label="Fragrance assistance and social links" className="fixed top-1/2 right-4 z-20 hidden -translate-y-1/2 min-[1400px]:block" data-social-panel>
      <ul className="flex flex-col items-center gap-3">
        <li aria-hidden="true" className="h-10 w-px bg-gradient-to-b from-transparent to-brand-gold/70" />
        {list.map((i) => (
          <li key={i.key} className="group relative">
            <a href={i.href} target="_blank" rel="noopener noreferrer" aria-label={i.ariaLabel} className={`${CIRCLE} size-11 ${FOCUS}`} data-social-link={i.key}>
              {i.icon}
            </a>
            {/* Visual tooltip only (the link already has its accessible name). */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 right-full mr-3 -translate-y-1/2 translate-x-1 rounded-full bg-brand-black px-3 py-1.5 text-[11.5px] font-medium tracking-[0.04em] whitespace-nowrap text-brand-ivory opacity-0 transition-[opacity,transform,translate,scale] duration-200 group-hover:translate-x-0 group-hover:opacity-100 group-focus-within:translate-x-0 group-focus-within:opacity-100 motion-reduce:transition-none"
            >
              {i.label}
            </span>
          </li>
        ))}
        <li aria-hidden="true" className="h-10 w-px bg-gradient-to-t from-transparent to-brand-gold/70" />
      </ul>
    </aside>
  );
}

/** The same links as labelled pill buttons, in the page flow (every screen size). */
export function SocialAssistInline(links: SocialAssistLinks) {
  const list = items(links, "size-[18px]");
  return (
    <ul className="flex flex-wrap items-center justify-center gap-3" data-social-inline>
      {list.map((i) => (
        <li key={i.key}>
          <a
            href={i.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={i.ariaLabel}
            className={`group inline-flex min-h-11 items-center gap-2.5 rounded-full bg-brand-ivory py-1.5 pr-5 pl-1.5 text-[13.5px] font-medium text-brand-black ring-1 ring-brand-gold/45 transition-colors duration-300 hover:bg-brand-black hover:text-brand-ivory motion-reduce:transition-none ${FOCUS}`}
            data-social-link={i.key}
          >
            <span className="inline-flex size-8 items-center justify-center rounded-full bg-brand-cream ring-1 ring-brand-gold/35 transition-colors duration-300 group-hover:bg-brand-ivory group-hover:text-brand-black">
              {i.icon}
            </span>
            {i.label}
          </a>
        </li>
      ))}
    </ul>
  );
}

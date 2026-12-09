import { Clock, Gem, Gift, ShieldCheck, type LucideIcon } from "lucide-react";
import type { ComponentType, SVGProps } from "react";

/** Line-art perfume bottle drawn to match Lucide's 24px / stroke style. */
export function PerfumeBottleIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <rect x="9" y="2" width="6" height="3.5" rx="0.75" />
      <path d="M10.5 5.5v2.5M13.5 5.5v2.5" />
      <rect x="5" y="8" width="14" height="14" rx="3" />
      <path d="M8.5 13.5h7" />
    </svg>
  );
}

type IconComponent = LucideIcon | ComponentType<SVGProps<SVGSVGElement>>;

export interface Benefit {
  title: string;
  description: string;
  Icon: IconComponent;
}

export const DEFAULT_BENEFITS: readonly Benefit[] = [
  { Icon: ShieldCheck, title: "Trusted Brand", description: "A fragrance brand you can trust." },
  { Icon: Clock, title: "Long Lasting", description: "All-day performance" },
  { Icon: Gem, title: "Premium Quality", description: "Expertly crafted blends" },
  { Icon: Gift, title: "Perfect for Gifting", description: "Elegant and luxury packaging" },
];

/**
 * One horizontal row of benefits at every width (never wrapped into rows).
 * Below `lg` the row is a swipeable track (native scroll with snap points):
 * items are sized so the next one peeks in, inviting a swipe; the track runs
 * to the screen edges and the section clips it, so the page itself never
 * scrolls sideways. From `lg` all four fit in one row with no scrolling.
 */
export function BenefitsStrip({ items = DEFAULT_BENEFITS }: { items?: readonly Benefit[] }) {
  return (
    <section aria-labelledby="benefits-heading" className="overflow-x-clip bg-brand-ivory" data-benefits>
      <h2 id="benefits-heading" className="sr-only">
        Why choose Luftansa
      </h2>
      <div className="mx-auto max-w-7xl py-3.5 min-[375px]:py-4 sm:py-6 lg:px-4 lg:py-8 xl:px-8">
        {/* Focusable so keyboard users can scroll it too (it has no focusable children). */}
        <ul
          tabIndex={0}
          aria-labelledby="benefits-heading"
          className="flex snap-x snap-mandatory scroll-px-4 overflow-x-auto overscroll-x-contain px-4 [scrollbar-width:none] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand-gold sm:scroll-px-8 sm:px-8 lg:grid lg:snap-none lg:grid-cols-4 lg:overflow-visible lg:px-0 [&::-webkit-scrollbar]:hidden"
          data-benefits-track
        >
          {items.map(({ Icon, title, description }, i) => (
            <li
              key={title}
              className={[
                "flex w-[min(46vw,200px)] shrink-0 snap-start flex-col items-center gap-1.5 px-1.5 text-center min-[375px]:px-2 sm:w-[276px] sm:flex-row sm:items-center sm:gap-3 sm:px-4 sm:text-left lg:w-auto lg:justify-center lg:gap-2.5 lg:px-2 xl:gap-3 xl:px-5",
                // Hairline separators between items, never on the outer edge.
                i > 0 ? "border-l border-brand-black/15" : "",
              ].join(" ")}
            >
              <Icon aria-hidden="true" className="size-5 shrink-0 text-brand-black min-[375px]:size-[21px] sm:size-8 lg:size-7 xl:size-8" strokeWidth={1.25} />
              <div className="min-w-0">
                <h3 className="font-serif lining-nums text-[13px] leading-tight font-semibold text-brand-black min-[375px]:text-[13.5px] sm:text-[16.5px] xl:text-[17.5px]">
                  {title}
                </h3>
                <p className="mt-0.5 text-balance text-[11px] leading-snug text-brand-text/75 min-[375px]:text-[11.5px] sm:text-[12.5px] lg:text-[12px] xl:text-[12.5px]">
                  {description}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

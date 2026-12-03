import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import { BotanicalBranch } from "@/components/motion/BotanicalBranch";
import { Reveal } from "@/components/motion/Reveal";
import { PerfumeBottleIcon } from "@/components/benefits/BenefitsStrip";
import { RollOnBottleIcon } from "./icons";
import { ProductCard, type ProductCardData } from "./ProductCard";

export const LISTING_IMAGE_SIZES = "(min-width: 1280px) 290px, (min-width: 1024px) 30vw, (min-width: 480px) 45vw, 90vw";

/**
 * The hummingbird's branch in the middle of a grid: a sprig resting on the top-left corner of one card's
 * photograph (low enough that the perched bird stays within the card, clear of the card above). Phones and
 * tablets: the third card; desktop (three or four columns): the fifth, in the second row.
 */
const gridBranches = (n: number) => ({ small: n >= 3 ? 2 : -1, large: n >= 6 ? 4 : -1 });

/** Product listing grid used by every listing page (one column on small phones, up to four on desktop). */
export function ProductGrid({ products, label }: { products: readonly ProductCardData[]; label: string }) {
  const at = gridBranches(products.length);
  return (
    <ul className="mt-10 grid grid-cols-1 gap-5 min-[480px]:grid-cols-2 sm:mt-12 sm:gap-6 lg:grid-cols-3 xl:grid-cols-4" aria-label={label}>
      {/* Cards below the fold rise in as they arrive, staggered across a row (at most 4 steps). */}
      {products.map((p, i) => (
        <Reveal as="li" key={p.slug} delayMs={(i % 4) * 90}>
          <div data-listing-product={p.slug} className="relative h-full">
            <ProductCard product={p} imageSizes={LISTING_IMAGE_SIZES} />
            {i === at.small || i === at.large ? (
              <BotanicalBranch variant="sprig" className={`top-14 left-1 lg:top-16 ${i === at.small && i === at.large ? "" : i === at.small ? "lg:hidden" : "hidden lg:block"}`} />
            ) : null}
          </div>
        </Reveal>
      ))}
    </ul>
  );
}

/** Empty listing: an elegant notice with a way onward (never a dead end). */
export function ListingEmpty({ text, kind = "spray", children }: { text: string; kind?: "spray" | "roll-on"; children?: ReactNode }) {
  const Icon = kind === "roll-on" ? RollOnBottleIcon : PerfumeBottleIcon;
  return (
    <div className="mx-auto mt-12 flex max-w-lg flex-col items-center rounded-[22px] bg-[radial-gradient(110%_80%_at_50%_30%,var(--brand-ivory)_0%,var(--brand-cream)_75%)] px-6 py-14 text-center ring-1 ring-brand-gold/20" data-listing-empty>
      <Icon aria-hidden="true" className="size-14 text-brand-gold/60" strokeWidth={0.75} />
      <p className="mt-5 max-w-xs font-serif text-[18px] leading-snug text-brand-text/80">{text}</p>
      {children}
    </div>
  );
}

/** Pill-shaped secondary link ("Shop Perfumes →"). */
export function PillLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="group inline-flex min-h-11 items-center gap-2 rounded-full border border-brand-gold/50 bg-white/70 px-5 py-2.5 text-[12px] font-medium tracking-[0.16em] text-brand-black uppercase transition-colors hover:border-brand-gold hover:bg-brand-ivory focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold"
    >
      {children}
      <ArrowRight aria-hidden="true" className="size-3.5 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" strokeWidth={1.75} />
    </Link>
  );
}

export function ListingCount({ count, noun = "fragrance" }: { count: number; noun?: string }) {
  if (!count) return null;
  return (
    <p className="mt-3 text-[12.5px] tracking-[0.08em] text-brand-text/60 uppercase" data-listing-count>
      {count} {count === 1 ? noun : `${noun}s`}
    </p>
  );
}

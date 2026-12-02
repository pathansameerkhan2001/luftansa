import Image from "next/image";
import { Reveal } from "@/components/motion/Reveal";
import { REVEAL_CHILD, REVEAL_LINE } from "@/components/motion/reveal-classes";
import { FlourishIcon } from "@/components/collection/icons";
import { HERO_BANNER } from "@/components/hero/hero-banner";
import { getAssetUrl } from "@/lib/assets";
import { productHref } from "@/lib/routes";
import { FRAGRANCE_PROFILES, getNoteImage } from "@/data/fragrance-profiles";
import { selectBestSellers } from "@/lib/storefront/collections";
import { getActiveStorefrontProducts } from "@/lib/storefront/products";
import { BestSellersShowcase, type BestSellerItem } from "./BestSellersShowcase";

async function buildItems(): Promise<BestSellerItem[]> {
  const allActive = await getActiveStorefrontProducts();
  // Products flagged as bestsellers in the admin, in display order.
  const selected = selectBestSellers(allActive);

  return selected.map((product) => {
    const profile = FRAGRANCE_PROFILES[product.slug] ?? {};
    const topNote = product.notes.top[0];
    const heartNote = product.notes.heart[0];
    const baseNote = product.notes.base[0];

    const notes = [
      {
        tier: "top" as const,
        name: topNote?.name ?? profile.notes?.top,
        image: topNote?.image ?? (profile.notes?.top ? getNoteImage(profile.notes.top) : undefined),
      },
      {
        tier: "middle" as const,
        name: heartNote?.name ?? profile.notes?.middle,
        image: heartNote?.image ?? (profile.notes?.middle ? getNoteImage(profile.notes.middle) : undefined),
      },
      {
        tier: "base" as const,
        name: baseNote?.name ?? profile.notes?.base,
        image: baseNote?.image ?? (profile.notes?.base ? getNoteImage(profile.notes.base) : undefined),
      },
    ];

    return {
      slug: product.slug,
      name: product.displayName,
      href: productHref(product.slug),
      options: product.options,
      concentration: product.concentration,
      gender: product.gender,
      image: product.mainImage,
      perfectFor: profile.perfectFor,
      description: product.description ?? profile.description,
      notes,
    };
  });
}

/** Leafy branch silhouette, blurred into a soft botanical shadow. */
function LeafShadow({ className }: { className?: string }) {
  const leaves = [
    [70, 60, -35], [120, 95, -20], [95, 150, -50], [165, 140, -10], [150, 205, -40],
    [215, 190, 5], [200, 255, -30], [265, 245, 15], [255, 305, -20], [310, 300, 25],
  ];
  return (
    <svg viewBox="0 0 380 380" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M20 10 C 120 120, 220 220, 360 370" stroke="currentColor" strokeWidth="4" fill="none" />
      {leaves.map(([x, y, r], i) => (
        <ellipse key={i} cx={x} cy={y} rx="34" ry="12" transform={`rotate(${r} ${x} ${y})`} />
      ))}
    </svg>
  );
}

/** "Best Sellers / Find Your Personality" homepage section (Server Component). */
export async function BestSellers() {
  const items = await buildItems();
  if (items.length === 0) return null;
  const textureSrc = HERO_BANNER.key ? getAssetUrl(HERO_BANNER.key) : HERO_BANNER.src;

  return (
    <section aria-labelledby="best-sellers-heading" className="relative isolate overflow-hidden bg-brand-cream">
      {/* Subtle photographic texture: the hero's ivory silk, heavily softened. */}
      {textureSrc ? (
        <Image
          src={textureSrc}
          alt=""
          fill
          sizes="100vw"
          quality={55}
          className="-z-20 object-cover opacity-[0.34] saturate-[0.85]"
        />
      ) : null}
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-[radial-gradient(70%_60%_at_50%_45%,rgba(255,253,248,0.9)_0%,rgba(255,253,248,0.55)_55%,rgba(248,245,236,0.2)_100%)]"
      />
      <LeafShadow className="pointer-events-none absolute -top-10 -left-16 -z-10 w-[260px] text-[#b8976a] opacity-[0.18] blur-[3px] sm:w-[380px]" />
      <svg
        aria-hidden="true"
        viewBox="0 0 400 220"
        fill="none"
        className="pointer-events-none absolute -top-6 -right-10 -z-10 hidden w-[420px] text-brand-gold opacity-60 md:block"
      >
        <path d="M10 10 C 150 40, 260 120, 395 200" stroke="currentColor" strokeWidth="2.5" />
        <path d="M40 0 C 170 30, 280 100, 400 160" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1" />
      </svg>

      <div className="mx-auto max-w-[1440px] px-4 pt-14 pb-16 sm:px-8 sm:pt-20 sm:pb-24">
        <Reveal as="header" self={false} className="mx-auto max-w-3xl text-center">
          <div aria-hidden="true" className="flex items-center justify-center gap-4 text-brand-gold sm:gap-6">
            <span className={`h-px w-16 origin-right bg-gradient-to-r from-transparent to-brand-gold/80 min-[400px]:w-24 sm:w-48 ${REVEAL_LINE}`} />
            <FlourishIcon className={`size-8 shrink-0 sm:size-9 ${REVEAL_CHILD}`} />
            <span className={`h-px w-16 origin-left bg-gradient-to-l from-transparent to-brand-gold/80 min-[400px]:w-24 sm:w-48 ${REVEAL_LINE}`} />
          </div>
          <p className={`${REVEAL_CHILD} delay-100 mt-3 text-[11px] font-semibold tracking-[0.3em] text-brand-black uppercase sm:text-[12px]`}>
            Best Sellers
          </p>
          <h2
            id="best-sellers-heading"
            className={`${REVEAL_CHILD} delay-150 mt-1 font-serif text-[34px] leading-[1.08] font-semibold italic tracking-[-0.01em] text-brand-black min-[400px]:text-[38px] sm:text-[46px] lg:text-[54px]`}
          >
            Find Your Personality
          </h2>
          <p className={`${REVEAL_CHILD} delay-250 mx-auto mt-3 max-w-2xl text-[14.5px] leading-relaxed text-pretty text-brand-text/80 sm:text-[16px]`}>
            Five Luftansa signatures, each made for a different mood. Pick one to see its notes, its moment and its
            sizes.
          </p>
        </Reveal>

        <Reveal className="mt-10 sm:mt-14" delayMs={120}>
          <BestSellersShowcase items={items} />
        </Reveal>
      </div>
    </section>
  );
}

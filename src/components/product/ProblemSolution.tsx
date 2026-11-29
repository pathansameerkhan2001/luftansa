import Image from "next/image";
import { PerfumeBottleIcon } from "@/components/benefits/BenefitsStrip";
import { Reveal } from "@/components/motion/Reveal";
import { PRODUCT_MAIN_PHOTO_SIZES } from "./gallery-sizes";

/**
 * What shoppers look for in a fragrance, phrased as their needs. Deliberately
 * no claims about longevity, oil concentration, ingredients, quality or
 * competitors (those need approved evidence first).
 */
const PROBLEMS: { title: string; body: string }[] = [
  { title: "Hard to find the right one", body: "You want a fragrance that truly feels like you, without the guesswork." },
  { title: "Ordinary fragrances", body: "You want a scent that feels distinctive, not forgettable." },
  { title: "One scent doesn't fit every moment", body: "You need fragrances that match your mood, style and occasion." },
];

/** Warm copper accent (≈5:1 on ivory, AA for any text size), alongside the brand gold. */
const ACCENT = "text-[#a8561f]";

/**
 * "Your Problems / Our Solution" section (Server Component): shopper needs on
 * the left, this product's own photograph in the centre, the brand's answer on
 * the right; stacked on smaller screens.
 *
 * The photograph is the product's main image, shown whole (contain: cap and
 * base never cropped). It uses the gallery's `sizes` and default quality, so
 * the browser resolves it to the same /media file the gallery already
 * downloaded: no extra request. It is lazy (below the fold) and its square
 * frame reserves the space, so nothing shifts.
 */
export function ProblemSolution({ name, image }: { name: string; image?: { src: string; alt: string } }) {
  return (
    <section aria-labelledby="problem-solution-heading" className="relative overflow-hidden bg-brand-ivory" data-problem-solution>
      <h2 id="problem-solution-heading" className="sr-only">
        Finding a fragrance that suits you
      </h2>
      <div className="mx-auto grid max-w-[1240px] grid-cols-1 items-center gap-12 px-4 py-16 sm:px-8 sm:py-24 lg:grid-cols-[minmax(0,1.05fr)_1px_minmax(0,0.95fr)_minmax(0,0.85fr)] lg:gap-x-12 xl:gap-x-16">
        {/* Your Problems */}
        <Reveal className="mx-auto w-full max-w-md lg:mx-0">
          <p data-problems className="flex items-center gap-3 text-[11px] font-medium tracking-[0.32em] text-brand-black/75 uppercase sm:text-[12px] lg:justify-start"><span aria-hidden="true" className="h-px w-8 bg-brand-gold" />
            The search
          </p>
          <h3 className="mt-2 text-[34px] leading-[1.05] font-bold tracking-[-0.02em] text-brand-black sm:text-[42px]">
            Your
            <br />
            Problems
          </h3>
          <ul className="mt-8 space-y-7 sm:mt-10">
            {PROBLEMS.map(({ title, body }) => (
              <li key={title} className="border-l-2 border-brand-gold/45 pl-5">
                <p className="text-[17px] leading-snug font-semibold text-brand-black sm:text-[18px]">{title}</p>
                <p className="mt-1 text-[15px] leading-relaxed text-pretty text-brand-text/75">{body}</p>
              </li>
            ))}
          </ul>
        </Reveal>

        {/* Divider (desktop: vertical line; stacked: a short rule). */}
        <div aria-hidden="true" className="mx-auto h-px w-16 bg-brand-gold/50 lg:h-[78%] lg:w-px lg:bg-gradient-to-b lg:from-transparent lg:via-brand-black/70 lg:to-transparent" />

        {/* Product visual */}
        <div className="mx-auto w-full max-w-[340px] sm:max-w-[380px] lg:max-w-none" data-problem-visual>
          <div className="relative aspect-square overflow-hidden rounded-[28px] bg-[radial-gradient(110%_80%_at_50%_40%,#ffffff_0%,var(--brand-ivory)_45%,var(--brand-cream)_100%)] shadow-[0_32px_60px_-36px_rgba(60,45,20,0.55)] ring-1 ring-brand-gold/30">
            {image ? (
              <Image src={image.src} alt={image.alt || `${name} bottle`} fill sizes={PRODUCT_MAIN_PHOTO_SIZES} loading="lazy" className="object-contain" />
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
                <PerfumeBottleIcon aria-hidden="true" className="size-20 text-brand-gold/60" strokeWidth={0.6} />
                <p className="mt-3 font-serif text-[24px] leading-tight font-semibold text-brand-black italic">{name}</p>
              </div>
            )}
          </div>
        </div>

        {/* Our Solution */}
        <Reveal className="mx-auto w-full max-w-md text-center lg:mx-0 lg:text-left" delayMs={120}>
          <p data-solution className="flex items-center justify-center gap-3 text-[11px] font-medium tracking-[0.32em] text-brand-black/75 uppercase sm:text-[12px] lg:justify-start"><span aria-hidden="true" className="h-px w-8 bg-brand-gold" />
            The Luftansa way
          </p>
          <h3 className={`mt-2 text-[34px] leading-[1.05] font-bold tracking-[-0.02em] sm:text-[42px] ${ACCENT}`}>
            Our
            <br className="hidden lg:block" /> Solution
          </h3>
          <p className="mt-6 font-serif text-[22px] leading-snug text-pretty text-brand-black italic sm:text-[24px]">
            Discover thoughtfully crafted fragrances inspired by character, elegance and the art of making an impression.
          </p>
          <span aria-hidden="true" className="mx-auto mt-7 block h-px w-12 bg-brand-gold lg:mx-0" />
        </Reveal>
      </div>
    </section>
  );
}

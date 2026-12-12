import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { LoopCarousel } from "@/components/collection/LoopCarousel";
import { LivingBotanical } from "@/components/botanical/LivingBotanical";
import { getAssetUrl } from "@/lib/assets";
import { NOTE_CATEGORIES, type NoteCategory } from "@/data/note-categories";

/** Homepage carousel: a slow continuous drift, in CSS px per second (calm; pauses on hover, keyboard focus, touch and off-screen). */
export const NOTES_DRIFT_SPEED = 30;

const BUTTON_CLASS =
  "inline-flex h-10 items-center justify-center gap-2 rounded-md border border-brand-gold px-3.5 text-[11px] font-semibold tracking-[0.12em] whitespace-nowrap text-brand-black uppercase min-[400px]:gap-2.5 min-[400px]:px-5 min-[400px]:tracking-[0.15em] sm:text-[11.5px]";

/**
 * Carousel slide widths, from the visible window (container units: the track
 * itself is wider than the screen): ~1.2 cards on phones, then ~2.4, ~3.3 and
 * ~4.2, so the next collection is always peeking in. 4rem = the window's side
 * insets (2rem each from `sm`); 2rem on phones.
 */
const SLIDE =
  "w-[min(320px,calc((100cqw-2rem)*0.84))] sm:w-[calc((100cqw-4rem-2.5rem)/2.4)] lg:w-[calc((100cqw-4rem-4.5rem)/3.3)] xl:w-[calc((100cqw-4rem-4.5rem)/4.2)]";
/** The slide widths above as `sizes` (the window is the viewport, at most 1600px), so phones and 1x screens get small files. */
const CAROUSEL_SIZES =
  "(min-width: 1280px) calc((min(100vw, 1600px) - 136px) / 4.2), (min-width: 1024px) calc((100vw - 136px) / 3.3), (min-width: 640px) calc((100vw - 104px) / 2.4), min(320px, calc((100vw - 32px) * 0.84))";
const GRID_SIZES = "(min-width: 1024px) calc((min(100vw, 1600px) - 112px) / 3), (min-width: 640px) calc((100vw - 92px) / 2), min(400px, calc(100vw - 32px))";

function NoteCard({
  category,
  sizes,
  maxImageWidth,
}: {
  category: NoteCategory;
  sizes: string;
  /** Largest variant offered: carousel cards are ≤350 CSS px, so 640 is already ~2× on phones. */
  maxImageWidth: number;
}) {
  const { label, title, image, href } = category;
  const variants = image.variants?.filter((v) => v.width <= maxImageWidth) ?? [];
  const largest = variants[variants.length - 1];
  const src = image.key ? getAssetUrl(image.key) : (largest?.src ?? image.src);

  return (
    <article
      className={`group/note relative flex h-full flex-col overflow-hidden rounded-[20px] bg-brand-ivory shadow-[0_1px_2px_rgba(23,23,23,0.04),0_16px_34px_-18px_rgba(23,23,23,0.22)] ring-1 ring-brand-gold/15 transition-[box-shadow,translate] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
        href
          ? "hover:-translate-y-1 hover:shadow-[0_1px_2px_rgba(23,23,23,0.05),0_24px_44px_-20px_rgba(60,45,20,0.36)] hover:ring-brand-gold/35 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-brand-gold motion-reduce:hover:translate-y-0"
          : ""
      }`}
      data-note-card={category.slug}
    >
      {/* The whole photograph, never cropped or stretched (square compositions in a square frame). */}
      <div data-carousel-media className="relative aspect-square bg-brand-cream">
        {src ? (
          // Plain <img>: real pre-sized variants (scripts/optimize-note-images.mjs) instead of the
          // site loader, which passes /public files through unresized. Always lazy: the section is
          // far below the fold, and eager cards were preloaded with the page, ahead of the hero
          // image (~220 KB on phones). The carousel requests them all as it approaches (LoopCarousel).
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            srcSet={variants.length > 0 ? variants.map((v) => `${v.src} ${v.width}w`).join(", ") : undefined}
            sizes={variants.length > 0 ? sizes : undefined}
            width={largest?.width ?? 640}
            height={largest?.width ?? 640}
            alt={image.alt}
            loading="lazy"
            decoding="async"
            draggable={false}
            className="absolute inset-0 size-full object-contain"
          />
        ) : null}
      </div>

      <div className="flex flex-1 flex-col items-center px-4 pt-4 pb-5 text-center sm:px-5 sm:pt-5 sm:pb-6">
        {/* The overlay label of the reference, moved off the photograph so the image stays clean. */}
        <p aria-hidden="true" className="text-[10.5px] font-semibold tracking-[0.28em] text-[#6b5328] uppercase sm:text-[11px]">
          {label}
        </p>
        <span aria-hidden="true" className="mt-2 block h-[2px] w-10 bg-brand-gold" />
        <h3 className="mt-2.5 font-serif text-[21px] leading-tight font-semibold text-brand-black sm:text-[23px] xl:text-[24px]">{title}</h3>
        <div className="mt-auto pt-4">
          {href ? (
            // The link covers the whole card (::after), so the image and title open the collection too.
            <Link
              href={href}
              draggable={false}
              className={`${BUTTON_CLASS} transition-colors duration-200 group-hover/note:bg-brand-gold/10 after:absolute after:inset-0 after:rounded-[20px] after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold`}
            >
              Explore Collection
              <span className="sr-only">: {title}</span>
              <ArrowRight aria-hidden="true" className="size-4 shrink-0 transition-transform duration-300 group-hover/note:translate-x-0.5 motion-reduce:transition-none" strokeWidth={1.75} />
            </Link>
          ) : (
            // No collection route exists yet: render the control without a link
            // (never a broken href). Set `href` in note-categories.ts to enable it.
            <span aria-disabled="true" className={`${BUTTON_CLASS} cursor-default`}>
              Explore Collection
              <span className="sr-only">: {title}</span>
              <ArrowRight aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.75} />
            </span>
          )}
        </div>
      </div>
    </article>
  );
}

/**
 * "Explore by Notes": the fragrance-note collection cards (Server Component).
 * Homepage: a seamless carousel that drifts slowly and continuously
 * (LoopCarousel autoplay: eases to a stop on hover, keyboard focus, touch,
 * off-screen; none with reduced motion; arrows,
 * arrow keys, drag, swipe and trackpad scrolling). The /notes page passes
 * layout="grid".
 */
export function ExploreByNotes({
  categories = NOTE_CATEGORIES,
  headingLevel = "h2",
  layout = "carousel",
}: {
  categories?: readonly NoteCategory[];
  headingLevel?: "h1" | "h2";
  layout?: "carousel" | "grid";
}) {
  if (categories.length === 0) return null;
  const Heading = headingLevel;
  // As a page (/notes, h1): below a breadcrumb, so the branch keeps clear of it (room above the eyebrow on phones and small tablets).
  const page = headingLevel === "h1";

  return (
    <section aria-labelledby="explore-notes-heading" className="cv-auto relative isolate overflow-x-clip bg-brand-cream" data-explore-notes={layout}>
      {layout === "carousel" ? (
        // Homepage only: delicate living sprigs from both upper corners, clear of the heading and the cards.
        <>
          <LivingBotanical
            composition="notesLeft"
            className="top-0 left-0 -z-10 w-[96px] min-[400px]:w-[104px] sm:w-[140px] md:w-[160px] lg:w-[250px] xl:w-[320px] 2xl:w-[380px]"
          />
          <LivingBotanical
            composition="notesRight"
            className="top-0 right-0 -z-10 w-[64px] min-[400px]:w-[72px] sm:w-[110px] md:w-[130px] lg:w-[210px] xl:w-[260px] 2xl:w-[300px]"
          />
        </>
      ) : null}
      <div className={`mx-auto max-w-[1600px] px-4 pb-14 sm:px-8 sm:pb-20 xl:pt-8 ${page ? "pt-24 sm:pt-[104px] md:pt-16" : "pt-14 sm:pt-16"}`}>
        <header className="relative mx-auto max-w-3xl text-center" data-reveal>
          <p className="flex items-center justify-center gap-2.5 text-[10px] font-medium tracking-[0.24em] whitespace-nowrap text-[#6b5328] uppercase min-[400px]:gap-3 min-[400px]:text-[11px] min-[400px]:tracking-[0.3em] sm:gap-5 sm:text-[13px] sm:tracking-[0.34em]">
            <span aria-hidden="true" className="h-px w-6 shrink-0 bg-brand-gold/80 min-[400px]:w-12 sm:w-20" />
            Explore our collections
            <span aria-hidden="true" className="h-px w-6 shrink-0 bg-brand-gold/80 min-[400px]:w-12 sm:w-20" />
          </p>
          <Heading
            id="explore-notes-heading"
            className="mt-2 font-serif text-[38px] leading-[1.05] font-semibold italic tracking-[-0.01em] text-brand-black min-[400px]:text-[42px] sm:text-[54px] lg:text-[62px]"
          >
            Explore by Notes
          </Heading>
          <p className="mx-auto mt-3 max-w-xl text-[14.5px] leading-relaxed text-pretty text-brand-text/80 sm:text-[16px]">
            Find your perfect fragrance from our curated note collections.
          </p>
        </header>

        {layout === "carousel" ? (
          <div className="mt-9 sm:mt-12" data-reveal>
            <LoopCarousel label="Fragrance note collections" controlNoun="collections" slideClassName={SLIDE} driftSpeed={NOTES_DRIFT_SPEED}>
              {categories.map((category) => (
                <NoteCard key={category.slug} category={category} sizes={CAROUSEL_SIZES} maxImageWidth={640} />
              ))}
            </LoopCarousel>
          </div>
        ) : (
          <ul className="mt-10 grid grid-cols-1 gap-6 sm:mt-14 sm:grid-cols-2 sm:gap-7 lg:grid-cols-3 lg:gap-6" data-reveal-stagger>
            {categories.map((category) => (
              <li key={category.slug} className="mx-auto w-full max-w-[400px] sm:max-w-none">
                <NoteCard category={category} sizes={GRID_SIZES} maxImageWidth={800} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

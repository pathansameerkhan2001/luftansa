import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ProductCarousel } from "@/components/collection/ProductCarousel";
import { getAssetUrl } from "@/lib/assets";
import { NOTE_CATEGORIES, type NoteCategory } from "@/data/note-categories";

const BUTTON_CLASS =
  "mt-4 inline-flex h-10 items-center justify-center gap-2.5 rounded-md border border-brand-gold px-5 text-[11.5px] font-semibold tracking-[0.15em] whitespace-nowrap text-brand-black uppercase sm:mt-5 sm:px-6";

/** Carousel slides: one card with a peek on phones, then ~2.25, ~2.6 and ~3.2 cards, so more is always in view. */
const SLIDE =
  "w-[82%] max-w-[340px] sm:w-[calc((100%-1.25rem)/2.25)] sm:max-w-none lg:w-[calc((100%-3rem)/2.6)] xl:w-[calc((100%-3rem)/3.2)]";
const CAROUSEL_IMAGE_SIZES = "(min-width: 1280px) 440px, (min-width: 1024px) 370px, (min-width: 640px) 44vw, 82vw";
const GRID_IMAGE_SIZES = "(min-width: 1280px) 31vw, (min-width: 640px) 46vw, 92vw";

function NoteCard({ category, imageSizes, eager = false }: { category: NoteCategory; imageSizes: string; eager?: boolean }) {
  const { label, title, description, image, href } = category;
  const src = image.key ? getAssetUrl(image.key) : image.src;
  const [labelFirst, ...labelRest] = label.split(" ");

  return (
    <article
      className={`group/note relative flex h-full flex-col overflow-hidden rounded-[20px] bg-brand-ivory shadow-[0_1px_2px_rgba(23,23,23,0.04),0_16px_34px_-18px_rgba(23,23,23,0.22)] ring-1 ring-brand-gold/15 transition-[box-shadow,translate] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
        href
          ? "hover:-translate-y-1 hover:shadow-[0_1px_2px_rgba(23,23,23,0.05),0_24px_44px_-20px_rgba(60,45,20,0.36)] hover:ring-brand-gold/35 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-brand-gold motion-reduce:hover:translate-y-0"
          : ""
      }`}
      data-note-card={category.slug}
    >
      <div data-carousel-media className="relative aspect-[16/10] overflow-hidden bg-brand-cream sm:aspect-[2/1] xl:aspect-[2.35/1]">
        {src ? (
          <Image
            src={src}
            alt={image.alt}
            fill
            sizes={imageSizes}
            quality={75}
            // In the carousel, lazy images only start loading once swiped into view (empty
            // frames mid-swipe): the six small images load up front, behind everything else.
            loading={eager ? "eager" : "lazy"}
            fetchPriority={eager ? "low" : undefined}
            draggable={false}
            className="object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/note:scale-[1.045] motion-reduce:transition-none motion-reduce:group-hover/note:scale-100"
            style={{ objectPosition: image.objectPosition ?? "50% 50%" }}
          />
        ) : null}
        {/* Scrim keeps the overlay label legible on bright photographs. */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[linear-gradient(160deg,rgba(23,17,8,0.62)_0%,rgba(23,17,8,0.28)_40%,rgba(23,17,8,0)_68%)]"
        />
        <p aria-hidden="true" className="absolute top-5 left-5 sm:top-6 sm:left-7 xl:top-7 xl:left-8">
          <span className="block font-serif text-[24px] leading-[1.02] font-semibold tracking-[0.04em] text-white uppercase drop-shadow-[0_1px_8px_rgba(0,0,0,0.35)] sm:text-[27px] xl:text-[31px]">
            {labelFirst}
            <br />
            {labelRest.join(" ")}
          </span>
          <span className="mt-3 block h-[2px] w-12 bg-brand-gold sm:w-14 xl:mt-3.5 xl:w-16" />
        </p>
      </div>

      <div className="flex flex-1 flex-col items-center px-5 pt-5 pb-6 text-center sm:pt-6 sm:pb-7">
        <h3 className="font-serif text-[22px] leading-tight font-semibold text-brand-black sm:text-[24px] xl:text-[26px]">{title}</h3>
        <p className="mt-1.5 text-[13.5px] leading-relaxed text-pretty text-brand-text/80 sm:text-[14.5px]">{description}</p>
        <div className="mt-auto">
          {href ? (
            // The link covers the whole card (::after), so the image and text open the collection too.
            <Link
              href={href}
              draggable={false}
              className={`${BUTTON_CLASS} transition-colors duration-200 group-hover/note:bg-brand-gold/10 after:absolute after:inset-0 after:rounded-[20px] after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold`}
            >
              Explore Collection
              <span className="sr-only">: {title}</span>
              <ArrowRight aria-hidden="true" className="size-4 transition-transform duration-300 group-hover/note:translate-x-0.5 motion-reduce:transition-none" strokeWidth={1.75} />
            </Link>
          ) : (
            // No collection route exists yet: render the control without a link
            // (never a broken href). Set `href` in note-categories.ts to enable it.
            <span aria-disabled="true" className={`${BUTTON_CLASS} cursor-default`}>
              Explore Collection
              <span className="sr-only">: {title}</span>
              <ArrowRight aria-hidden="true" className="size-4" strokeWidth={1.75} />
            </span>
          )}
        </div>
      </div>
    </article>
  );
}

/**
 * "Explore by Notes": the fragrance-note collection cards (Server Component).
 * Homepage: one horizontal carousel (swipe, mouse drag, arrows and dots; the
 * shared ProductCarousel). The /notes page passes layout="grid".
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

  return (
    <section aria-labelledby="explore-notes-heading" className="overflow-x-clip bg-brand-cream" data-explore-notes={layout}>
      <div className="mx-auto max-w-[1600px] px-4 pt-6 pb-14 sm:px-8 sm:pt-8 sm:pb-20">
        <header className="mx-auto max-w-3xl text-center">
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
          <div className="mt-9 sm:mt-12">
            {/* The track runs to the screen edges (cards slide off-screen, never cut at an invisible line); cards snap to the content edge. */}
            <ProductCarousel
              label="Fragrance note collections"
              controlNoun="collections"
              slideClassName={SLIDE}
              trackClassName="-mx-4 px-4 scroll-px-4 pt-2 pb-7 sm:-mx-8 sm:px-8 sm:scroll-px-8"
              subtleArrows
              drag
            >
              {categories.map((category) => (
                <NoteCard key={category.slug} category={category} imageSizes={CAROUSEL_IMAGE_SIZES} eager />
              ))}
            </ProductCarousel>
          </div>
        ) : (
          <ul className="mt-10 grid grid-cols-1 gap-6 sm:mt-14 sm:grid-cols-2 sm:gap-7 xl:grid-cols-3 xl:gap-6">
            {categories.map((category) => (
              <li key={category.slug} className="mx-auto w-full max-w-[460px] sm:max-w-none">
                <NoteCard category={category} imageSizes={GRID_IMAGE_SIZES} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

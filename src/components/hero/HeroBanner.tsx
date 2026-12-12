import Link from "next/link";
import { getImageProps } from "next/image";
import { ArrowRight } from "lucide-react";
import type { CSSProperties } from "react";
import { MOBILE_MAX_WIDTH_PX } from "@/lib/cms/fields";
import type { HeroView } from "@/lib/cms/modules/hero";
import type { HeroHeight } from "@/lib/cms/modules/hero-height";
import { HERO_BOX_HEIGHT, HERO_FIT_STYLE, HERO_FIT_VARS, heroBackdropClass, heroBackdropNeed, heroHeightStyle } from "./hero-sizing";
import { HeroVideo } from "./HeroVideo";
import { HeroPreload, heroImageProps } from "./hero-image";

/** 1×1 transparent GIF: the <source> a <picture> resolves to on the breakpoint where it is hidden, so it downloads nothing real. */
const BLANK = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const PHONE = `(max-width: ${MOBILE_MAX_WIDTH_PX}px)`;
const WIDER = `(min-width: ${MOBILE_MAX_WIDTH_PX + 1}px)`;

/**
 * Inline style for a hero <img>: with a known shape, the bounded fit
 * (hero-sizing.ts: never more than the allowed trim, the rest shown whole over
 * the backdrop); unknown, a plain cover of the box around the focal point.
 */
function fitStyle(base: CSSProperties | undefined, aspect: number | undefined, extra: CSSProperties = {}): CSSProperties {
  return aspect ? ({ ...base, ...HERO_FIT_STYLE, "--fa": aspect.toFixed(4), ...extra } as CSSProperties) : { ...base, ...extra };
}

/**
 * One hero image. `hideOn` art-directs it: on the other breakpoint the
 * <picture> resolves to a blank GIF (nothing real is downloaded) and is
 * display:none (out of the accessibility tree), so each device downloads and
 * announces only the image it shows.
 */
function HeroImage({ src, alt, aspect, hideOn, priority, fit, positionClass = "", positionStyle }: { src: string; alt: string; aspect?: number; hideOn?: "phone" | "wider"; priority: boolean; fit: string; positionClass?: string; positionStyle?: CSSProperties }) {
  const props = heroImageProps(src, alt, { fill: true }, priority);
  const img = (
    // eslint-disable-next-line @next/next/no-img-element -- art-directed <picture> needs a plain <img> (props come from next/image getImageProps)
    <img {...props} alt={alt} className={`object-cover ${fit} ${positionClass}`} style={fitStyle(props.style, aspect, positionStyle)} />
  );
  if (!hideOn) return img;
  return (
    <>
      <HeroPreload img={props} media={hideOn === "phone" ? WIDER : PHONE} />
      <picture className={hideOn === "phone" ? "hidden sm:contents" : "contents sm:hidden"}>
        <source media={hideOn === "phone" ? PHONE : WIDER} srcSet={BLANK} />
        {img}
      </picture>
    </>
  );
}

/** Soft blurred fill behind a hero image that does not fill its box (decorative; tiny, lazily loaded; shown only where needed). */
export function HeroBackdrop({ src, className }: { src: string; className: string }) {
  const { props } = getImageProps({ src, alt: "", width: 96, height: 54, quality: 50 });
  return (
    // eslint-disable-next-line @next/next/no-img-element -- decorative backdrop built from next/image getImageProps
    <img {...props} alt="" aria-hidden="true" loading="lazy" className={`pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover blur-2xl ${className}`} />
  );
}

/**
 * CMS hero (Server Component): full-width image with optional muted video,
 * heading, subtitle and button, in a box of the administrator's height for
 * each kind of screen (reserved by CSS: no layout shift). The image fills the
 * box around its focal point within safe trim limits (hero-sizing.ts):
 *   - phones show the mobile image (or the desktop image when there is none),
 *     covering the phone box around the mobile focal point;
 *   - tablets and desktops show the desktop image around the desktop focal point.
 * Used by the homepage, by a single Hero Slide and by the admin previews.
 */
export function HeroBanner({
  view,
  heights,
  className = "",
  priority = true,
  aspects = {},
}: {
  view: HeroView;
  heights: HeroHeight;
  className?: string;
  priority?: boolean;
  /** Width ÷ height of the desktop and mobile images, when known (src/lib/media/image-aspect.ts). Unknown: plain cover. */
  aspects?: { desktop?: number; mobile?: number };
}) {
  const { desktop, mobile, heading, subtitle, cta } = view;
  const sameImage = desktop.imageSrc === mobile.imageSrc && desktop.alt === mobile.alt;
  const hasText = Boolean(heading || subtitle || cta);
  const internal = cta?.href.startsWith("/");
  const mobileAspect = sameImage ? aspects.desktop : aspects.mobile;

  const desktopNeed = heroBackdropNeed(aspects.desktop, heights);
  // Only tablets and desktops can need one (phones always cover); never downloaded otherwise.
  const desktopBackdrop = heroBackdropClass(desktopNeed, "wider");

  return (
    <section
      aria-label={heading ? undefined : "Luftansa Fragrances"}
      aria-labelledby={heading ? "hero-heading" : undefined}
      className={`relative w-full bg-brand-cream ${className}`}
      data-hero="cms"
    >
      <div className={`relative w-full overflow-hidden [container-type:size] ${HERO_BOX_HEIGHT}`} style={heroHeightStyle(heights) as CSSProperties} data-hero-box>
        {desktopBackdrop ? <HeroBackdrop src={desktop.imageSrc} className={desktopBackdrop} /> : null}
        {sameImage ? (
          // One image; the focal point still differs between phones and wider screens.
          <HeroImage
            src={desktop.imageSrc}
            alt={desktop.alt}
            aspect={aspects.desktop}
            priority={priority}
            fit={HERO_FIT_VARS.coverOnPhones}
            positionClass="[object-position:var(--hero-pos-m)] sm:[object-position:var(--hero-pos-d)]"
            positionStyle={{ "--hero-pos-m": mobile.position, "--hero-pos-d": desktop.position } as CSSProperties}
          />
        ) : (
          <>
            <HeroImage src={desktop.imageSrc} alt={desktop.alt} aspect={aspects.desktop} hideOn="phone" priority={priority} fit={HERO_FIT_VARS.bounded} positionStyle={{ objectPosition: desktop.position }} />
            <HeroImage src={mobile.imageSrc} alt={mobile.alt} aspect={mobileAspect} hideOn="wider" priority={priority} fit={HERO_FIT_VARS.coverOnPhones} positionStyle={{ objectPosition: mobile.position }} />
          </>
        )}

        {desktop.videoSrc || mobile.videoSrc ? (
          <HeroVideo desktopSrc={desktop.videoSrc} mobileSrc={mobile.videoSrc} desktopPosition={desktop.position} mobilePosition={mobile.position} />
        ) : null}

        {hasText ? (
          <>
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-t from-black/65 via-black/20 to-transparent sm:bg-gradient-to-r sm:from-black/60 sm:via-black/25" />
            <div className="absolute inset-x-0 bottom-0 z-10 sm:inset-y-0 sm:flex sm:items-center">
              <div className="mx-auto w-full max-w-7xl px-5 pb-8 sm:px-8 sm:pb-0 lg:px-10">
                <div className="max-w-xl text-white">
                  {/* h2: the homepage has one stable h1 (src/app/page.tsx); hero slides rotate and may have no heading. */}
                  {heading ? (
                    <h2 id="hero-heading" className="font-serif text-[30px] leading-[1.06] font-semibold text-balance sm:text-[44px] lg:text-[60px]">
                      {heading}
                    </h2>
                  ) : null}
                  {subtitle ? <p className="mt-2.5 max-w-md text-[14.5px] leading-relaxed text-white/85 sm:mt-4 sm:text-[17px]">{subtitle}</p> : null}
                  {cta ? (
                    <Link
                      href={cta.href}
                      {...(internal ? {} : { target: "_blank", rel: "noopener noreferrer" })}
                      className="group mt-5 inline-flex h-11 items-center gap-2.5 rounded-full bg-brand-ivory px-6 text-[12.5px] font-semibold tracking-[0.16em] text-brand-black uppercase ring-1 ring-brand-gold/60 transition-[background-color,color,scale] duration-300 hover:bg-brand-gold hover:text-brand-black active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:mt-7 sm:h-12 sm:px-7"
                    >
                      {cta.label}
                      <ArrowRight aria-hidden="true" className="size-4 transition-transform duration-300 ease-luxe group-hover:translate-x-1 motion-reduce:transition-none" strokeWidth={1.75} />
                      {internal ? null : <span className="sr-only"> (opens in a new tab)</span>}
                    </Link>
                  ) : null}
                </div>
              </div>
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}

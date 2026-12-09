import { getAssetUrl } from "@/lib/assets";
import { MOBILE_MAX_WIDTH_PX, visibilityClassName } from "@/lib/cms/fields";
import { loadPublished } from "@/lib/cms/loader";
import { HERO_MODULE, heroPayloadSchema, resolveHeroView, type HeroPayload } from "@/lib/cms/modules/hero";
import { HERO_SETTINGS_MODULE, HERO_SLIDES_MODULE, heroSlidePayloadSchema, resolveHeroSettings, type HeroSettings } from "@/lib/cms/modules/hero-slides";
import { getImageAspect } from "@/lib/media/image-aspect";
import { HERO_SLIDES, type HeroBannerConfig } from "./hero-banner";
import { HeroBanner } from "./HeroBanner";
import type { HeroImgProps, HeroSlideClient } from "./HeroSlides";
// Code-split slideshow: its script loads only when slides are rendered.
import { HeroSlidesLazy as HeroSlides } from "./HeroSlidesLazy";
import { heroImageProps } from "./hero-image";
import { heroBoxAspect, heroPhoneBoxAspect, heroWholePhoneBoxAspect } from "./hero-sizing";
import { HeroStage, type ResolvedHeroImage } from "./HeroStage";

/**
 * Today's approved hero: image-only, full width (no text, controls or overlays).
 * Shown until a Hero Section is published in the admin, and whenever the
 * database cannot be read.
 */
export function FallbackHero({ slides = HERO_SLIDES }: { slides?: readonly HeroBannerConfig[] }) {
  const resolved: ResolvedHeroImage[] = slides.flatMap((banner) => {
    const src = banner.key ? getAssetUrl(banner.key) : banner.src;
    return src ? [{ src, alt: banner.alt, position: banner.objectPosition ?? { base: "50% 50%" } }] : [];
  });
  if (resolved.length === 0) return null;
  return <HeroStage slides={resolved} />;
}

/** Renders a stored hero payload, or null when it no longer satisfies the schema. */
export async function renderHeroPayload(payload: unknown, visibility: { desktop: boolean; mobile: boolean }) {
  const parsed = heroPayloadSchema.safeParse(payload);
  if (!parsed.success) return null;
  const className = visibilityClassName(visibility);
  if (className === null) return null;
  // Image shapes size the hero (taller on every screen, sides trimmed at most 25%); unknown → shown whole.
  const desktopKey = parsed.data.desktop.image.key;
  const mobileKey = parsed.data.mobile.image?.key;
  const [desktop, mobile] = await Promise.all([getImageAspect(desktopKey), mobileKey && mobileKey !== desktopKey ? getImageAspect(mobileKey) : undefined]);
  return <HeroBanner view={resolveHeroView(parsed.data, getAssetUrl)} className={className} aspects={{ desktop, mobile }} />;
}

/**
 * next/image attributes for a hero image (server), passed to the client carousel as plain data.
 * Only the first slide's image(s) are prioritised (and preloaded by HeroSlides for the screens that show them).
 */
function heroImg(src: string, alt: string, priority: boolean): HeroImgProps {
  const props = heroImageProps(src, alt, { fill: true }, priority);
  // The carousel positions and sizes the image itself (absolute, object-fit cover).
  const { style: _style, ...rest } = props;
  void _style;
  return { ...rest, src: props.src };
}

/**
 * Renders the active Hero Slides (Admin → Hero Slides), or null when there are
 * none to show. One slide is shown exactly like the single Hero Section; two
 * or more become the carousel.
 */
export async function renderHeroSlides(items: readonly { id: string; payload: unknown }[], settings: HeroSettings) {
  const valid = items.flatMap((item) => {
    const parsed = heroSlidePayloadSchema.safeParse(item.payload);
    return parsed.success ? [{ id: item.id, payload: parsed.data }] : [];
  });
  if (valid.length === 0) return null;
  if (valid.length === 1) return renderHeroPayload(valid[0].payload, { desktop: true, mobile: true });

  // Box shape: with text on any slide, the Hero Section's text layout (6:5 phones, 8:5 tablets, tall desktop),
  // so headings, descriptions and buttons always have room; image-only slides take the first slide's image
  // shape (taller than a wide banner on phones, sides trimmed at most 25%).
  const first = valid[0].payload;
  const hasText = valid.some(({ payload }) => Boolean(payload.heading || payload.subtitle || payload.cta));
  const [desktopAspect, mobileAspect] = hasText
    ? [undefined, undefined]
    : await Promise.all([
        getImageAspect(first.desktop.image.key),
        first.mobile.image && first.mobile.image.key !== first.desktop.image.key ? getImageAspect(first.mobile.image.key) : undefined,
      ]);
  const phoneAspect = first.mobile.image ? mobileAspect : desktopAspect;
  // A dedicated mobile image is composed for phones: shown whole at mobile stage height; otherwise the desktop image, side-trimmed.
  const box = desktopAspect && phoneAspect ? { desktop: heroBoxAspect(desktopAspect), mobile: first.mobile.image ? heroWholePhoneBoxAspect(phoneAspect) : heroPhoneBoxAspect(phoneAspect) } : null;

  const slides: HeroSlideClient[] = valid.map(({ id, payload }, i) => {
    const view = resolveHeroView(payload, getAssetUrl);
    const separateMobile = Boolean(payload.mobile.image) && (view.mobile.imageSrc !== view.desktop.imageSrc || view.mobile.alt !== view.desktop.alt);
    return {
      id,
      desktop: { img: heroImg(view.desktop.imageSrc, view.desktop.alt, i === 0), alt: view.desktop.alt, position: view.desktop.position, videoSrc: view.desktop.videoSrc },
      mobile: {
        ...(separateMobile ? { img: heroImg(view.mobile.imageSrc, view.mobile.alt, i === 0) } : {}),
        alt: view.mobile.alt,
        position: view.mobile.position,
        videoSrc: view.mobile.videoSrc,
      },
      ...(view.heading ? { heading: view.heading } : {}),
      ...(view.subtitle ? { subtitle: view.subtitle } : {}),
      ...(view.cta ? { cta: view.cta } : {}),
    };
  });
  return (
    <HeroSlides
      slides={slides}
      autoplay={settings.autoplay}
      intervalMs={settings.intervalSeconds * 1000}
      transition={settings.transition}
      box={box}
      phoneMaxWidth={MOBILE_MAX_WIDTH_PX}
    />
  );
}

/**
 * Homepage hero (Server Component).
 *   - Active Hero Slides (Admin → Hero Slides)      -> the slides.
 *   - Otherwise, the single Hero Section, as before:
 *   - Nothing published yet, or database unavailable -> today's hero (unchanged).
 *   - Published                                     -> the CMS hero.
 *   - Deactivated in the admin                      -> no hero.
 */
export async function HeroSection() {
  const [slides, settings] = await Promise.all([loadPublished(HERO_SLIDES_MODULE, []), loadPublished(HERO_SETTINGS_MODULE, [])]);
  if (slides.source === "cms" && slides.items.length > 0) {
    const rendered = await renderHeroSlides(slides.items, resolveHeroSettings(settings.items));
    if (rendered) return rendered;
  }
  const result = await loadPublished<HeroPayload>(HERO_MODULE, []);
  if (result.source === "fallback") return <FallbackHero />;
  const item = result.items[0];
  if (!item) return null;
  const rendered = await renderHeroPayload(item.payload, item.visibility);
  if (rendered === null && !heroPayloadSchema.safeParse(item.payload).success) {
    // Stored content no longer matches the schema: keep the site whole.
    console.error("[cms] hero: published payload is invalid, serving today's hero");
    return <FallbackHero />;
  }
  return rendered;
}

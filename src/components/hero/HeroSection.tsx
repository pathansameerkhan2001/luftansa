import type { CSSProperties } from "react";
import { getImageProps } from "next/image";
import { getAssetUrl } from "@/lib/assets";
import { MOBILE_MAX_WIDTH_PX, visibilityClassName } from "@/lib/cms/fields";
import { loadPublished } from "@/lib/cms/loader";
import { HERO_MODULE, heroImageKeys, heroPayloadSchema, resolveHeroView, type HeroPayload } from "@/lib/cms/modules/hero";
import { HERO_HEIGHT_MODULE, resolveHeroHeight, type HeroHeight } from "@/lib/cms/modules/hero-height";
import { HERO_SETTINGS_MODULE, HERO_SLIDES_MODULE, heroSlidePayloadSchema, resolveHeroSettings, slideHeroHeight, type HeroSettings } from "@/lib/cms/modules/hero-slides";
import { getImageAspect } from "@/lib/media/image-aspect";
import { HERO_SLIDES, type HeroBannerConfig } from "./hero-banner";
import { HeroBanner } from "./HeroBanner";
import type { HeroImgProps, HeroSlideClient } from "./HeroSlides";
// Code-split slideshow: its script loads only when slides are rendered.
import { HeroSlidesLazy as HeroSlides } from "./HeroSlidesLazy";
import { heroImageProps } from "./hero-image";
import { heroBackdropClass, heroBackdropNeed, heroHeightStyle } from "./hero-sizing";
import { HeroStage, type ResolvedHeroImage } from "./HeroStage";

/**
 * Today's approved hero: image-only, full width (no text, controls or overlays).
 * Shown until a Hero Section is published in the admin, and whenever the
 * database cannot be read; at the published hero heights (or the defaults).
 */
export function FallbackHero({ slides = HERO_SLIDES, heights }: { slides?: readonly HeroBannerConfig[]; heights: HeroHeight }) {
  const resolved: ResolvedHeroImage[] = slides.flatMap((banner) => {
    const src = banner.key ? getAssetUrl(banner.key) : banner.src;
    return src ? [{ src, alt: banner.alt, position: banner.objectPosition ?? { base: "50% 50%" } }] : [];
  });
  if (resolved.length === 0) return null;
  return <HeroStage slides={resolved} heightStyle={heroHeightStyle(heights) as CSSProperties} />;
}

/** The published hero heights (Admin → Hero → Hero height), or the recommended defaults. */
export async function loadHeroHeight(): Promise<HeroHeight> {
  const result = await loadPublished(HERO_HEIGHT_MODULE, []);
  return resolveHeroHeight(result.items);
}

/**
 * Renders a stored hero payload (a Hero Section, or one Hero Slide) at the given
 * heights, or null when it no longer satisfies the schema.
 */
export async function renderHeroPayload(payload: unknown, visibility: { desktop: boolean; mobile: boolean }, heights: HeroHeight) {
  // The slide schema is the Hero Section's plus an optional height (heights are passed in, already resolved).
  const parsed = heroSlidePayloadSchema.safeParse(payload);
  if (!parsed.success) return null;
  const className = visibilityClassName(visibility);
  if (className === null) return null;
  // Image shapes let each image fill the box within the safe trim limits; unknown → a plain cover.
  // Each screen's image (the other screen's when one is missing; none: the built-in image, a plain cover).
  const { desktop: desktopKey, mobile: mobileKey } = heroImageKeys(parsed.data);
  const [desktop, mobile] = await Promise.all([desktopKey ? getImageAspect(desktopKey) : undefined, mobileKey && mobileKey !== desktopKey ? getImageAspect(mobileKey) : undefined]);
  return <HeroBanner view={resolveHeroView(parsed.data, getAssetUrl)} heights={heights} className={className} aspects={{ desktop, mobile: mobileKey === desktopKey ? desktop : mobile }} />;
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

/** Tiny blurred backdrop image (same as HeroBanner's): lazily loaded, only for slides that may not fill the box. */
function backdropImg(src: string): HeroImgProps {
  const { props } = getImageProps({ src, alt: "", width: 96, height: 54, quality: 50, loading: "lazy" });
  const { style: _style, ...rest } = props;
  void _style;
  return { ...rest, src: props.src };
}

/**
 * Renders the active Hero Slides (Admin → Hero Slides), or null when there are
 * none to show. One slide is shown exactly like the single Hero Section; two
 * or more become the carousel. Each slide is shown at its own height override,
 * or the global hero heights.
 */
export async function renderHeroSlides(items: readonly { id: string; payload: unknown }[], settings: HeroSettings, globalHeights: HeroHeight) {
  const valid = items.flatMap((item) => {
    const parsed = heroSlidePayloadSchema.safeParse(item.payload);
    return parsed.success ? [{ id: item.id, payload: parsed.data }] : [];
  });
  if (valid.length === 0) return null;
  if (valid.length === 1) return renderHeroPayload(valid[0].payload, { desktop: true, mobile: true }, slideHeroHeight(valid[0].payload, globalHeights));

  // Every slide's image shapes (cached per image), so each one is fitted by the same rule as the Hero Section.
  const aspects = await Promise.all(
    valid.map(({ payload }) => {
      const keys = heroImageKeys(payload);
      return Promise.all([keys.desktop ? getImageAspect(keys.desktop) : undefined, keys.mobile && keys.mobile !== keys.desktop ? getImageAspect(keys.mobile) : undefined]);
    }),
  );

  const slides: HeroSlideClient[] = valid.map(({ id, payload }, i) => {
    const view = resolveHeroView(payload, getAssetUrl);
    const heights = slideHeroHeight(payload, globalHeights);
    const separateMobile = Boolean(payload.mobile.image) && (view.mobile.imageSrc !== view.desktop.imageSrc || view.mobile.alt !== view.desktop.alt);
    const [dA, mA0] = aspects[i];
    const mA = separateMobile ? (mA0 ?? (payload.mobile.image?.key === payload.desktop.image?.key ? dA : undefined)) : dA;
    // Only where this slide's image may leave space in the box: tablets and desktops (phones always cover). Lazy, tiny; never downloaded otherwise.
    const desktopBackdrop = heroBackdropClass(heroBackdropNeed(dA, heights), "wider");
    return {
      id,
      heights,
      desktop: {
        img: heroImg(view.desktop.imageSrc, view.desktop.alt, i === 0),
        alt: view.desktop.alt,
        position: view.desktop.position,
        videoSrc: view.desktop.videoSrc,
        ...(dA ? { aspect: dA } : {}),
        ...(desktopBackdrop ? { backdrop: backdropImg(view.desktop.imageSrc), backdropClass: desktopBackdrop } : {}),
      },
      mobile: {
        ...(separateMobile ? { img: heroImg(view.mobile.imageSrc, view.mobile.alt, i === 0) } : {}),
        alt: view.mobile.alt,
        position: view.mobile.position,
        videoSrc: view.mobile.videoSrc,
        ...(mA ? { aspect: mA } : {}),
      },
      ...(view.heading ? { heading: view.heading } : {}),
      ...(view.subtitle ? { subtitle: view.subtitle } : {}),
      ...(view.cta ? { cta: view.cta } : {}),
    };
  });
  return <HeroSlides slides={slides} autoplay={settings.autoplay} intervalMs={settings.intervalSeconds * 1000} transition={settings.transition} phoneMaxWidth={MOBILE_MAX_WIDTH_PX} />;
}

/**
 * Homepage hero (Server Component).
 * Heights: Admin → Hero → Hero height (published), or the recommended defaults.
 *   - Active Hero Slides (Admin → Hero Slides)      -> the slides.
 *   - Otherwise, the single Hero Section, as before:
 *   - Nothing published yet, or database unavailable -> today's hero (unchanged).
 *   - Published                                     -> the CMS hero.
 *   - Deactivated in the admin                      -> no hero.
 */
export async function HeroSection() {
  const [slides, settings, heights] = await Promise.all([loadPublished(HERO_SLIDES_MODULE, []), loadPublished(HERO_SETTINGS_MODULE, []), loadHeroHeight()]);
  if (slides.source === "cms" && slides.items.length > 0) {
    const rendered = await renderHeroSlides(slides.items, resolveHeroSettings(settings.items), heights);
    if (rendered) return rendered;
  }
  const result = await loadPublished<HeroPayload>(HERO_MODULE, []);
  if (result.source === "fallback") return <FallbackHero heights={heights} />;
  const item = result.items[0];
  if (!item) return null;
  const rendered = await renderHeroPayload(item.payload, item.visibility, heights);
  if (rendered === null && !heroPayloadSchema.safeParse(item.payload).success) {
    // Stored content no longer matches the schema: keep the site whole.
    console.error("[cms] hero: published payload is invalid, serving today's hero");
    return <FallbackHero heights={heights} />;
  }
  return rendered;
}

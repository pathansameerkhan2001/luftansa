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
import { getImageProps } from "next/image";
import { heroImageProps } from "./hero-image";
import { heroBoxAspect, heroNeedsBackdrop, heroPhoneBoxAspect, heroWholePhoneBoxAspect } from "./hero-sizing";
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
 * or more become the carousel.
 */
export async function renderHeroSlides(items: readonly { id: string; payload: unknown }[], settings: HeroSettings) {
  const valid = items.flatMap((item) => {
    const parsed = heroSlidePayloadSchema.safeParse(item.payload);
    return parsed.success ? [{ id: item.id, payload: parsed.data }] : [];
  });
  if (valid.length === 0) return null;
  if (valid.length === 1) return renderHeroPayload(valid[0].payload, { desktop: true, mobile: true });

  // Every slide's image shapes (cached per image), so each one is fitted by the same rule as the Hero Section.
  const aspects = await Promise.all(
    valid.map(({ payload }) =>
      Promise.all([
        getImageAspect(payload.desktop.image.key),
        payload.mobile.image && payload.mobile.image.key !== payload.desktop.image.key ? getImageAspect(payload.mobile.image.key) : undefined,
      ]),
    ),
  );

  // Box shape: with text on any slide, the Hero Section's text layout (square phones, 3:2 tablets, tall desktop),
  // so headings, descriptions and buttons always have room; image-only slides take the first slide's image
  // shape (taller than a wide banner on phones, sides trimmed at most 25%), exactly like the Hero Section.
  // Every other slide is fitted inside that box by the universal rule: within the trim limits around its own
  // focal point, otherwise whole over its blurred copy (never a heavy crop because its shape differs).
  const first = valid[0].payload;
  const hasText = valid.some(({ payload }) => Boolean(payload.heading || payload.subtitle || payload.cta));
  const [desktopAspect, mobileAspect] = aspects[0];
  const phoneAspect = first.mobile.image ? (mobileAspect ?? (first.mobile.image.key === first.desktop.image.key ? desktopAspect : undefined)) : desktopAspect;
  // A dedicated mobile image is composed for phones: shown whole at mobile stage height; otherwise the desktop image, side-trimmed.
  const box =
    !hasText && desktopAspect && phoneAspect
      ? { desktop: heroBoxAspect(desktopAspect), mobile: first.mobile.image ? heroWholePhoneBoxAspect(phoneAspect) : heroPhoneBoxAspect(phoneAspect) }
      : null;
  // Image shape each box was made for (none for the fixed text-layout boxes: any shape may leave space).
  const boxDesktopImage = box ? desktopAspect : undefined;
  const boxPhoneImage = box ? phoneAspect : undefined;

  const slides: HeroSlideClient[] = valid.map(({ id, payload }, i) => {
    const view = resolveHeroView(payload, getAssetUrl);
    const separateMobile = Boolean(payload.mobile.image) && (view.mobile.imageSrc !== view.desktop.imageSrc || view.mobile.alt !== view.desktop.alt);
    const [dA, mA0] = aspects[i];
    const mA = separateMobile ? (mA0 ?? (payload.mobile.image?.key === payload.desktop.image.key ? dA : undefined)) : dA;
    // Wider screens: as the Hero Section (heroNeedsBackdrop). Phones: the box is always filled by an image of its own shape.
    const desktopBackdrop = Boolean(dA) && (!boxDesktopImage || heroNeedsBackdrop(dA, boxDesktopImage));
    const phoneBackdrop = Boolean(mA) && (!boxPhoneImage || Math.abs(mA! / boxPhoneImage - 1) > 0.02);
    return {
      id,
      desktop: {
        img: heroImg(view.desktop.imageSrc, view.desktop.alt, i === 0),
        alt: view.desktop.alt,
        position: view.desktop.position,
        videoSrc: view.desktop.videoSrc,
        ...(dA ? { aspect: dA } : {}),
        ...(desktopBackdrop || (!separateMobile && phoneBackdrop) ? { backdrop: backdropImg(view.desktop.imageSrc) } : {}),
      },
      mobile: {
        ...(separateMobile ? { img: heroImg(view.mobile.imageSrc, view.mobile.alt, i === 0) } : {}),
        alt: view.mobile.alt,
        position: view.mobile.position,
        videoSrc: view.mobile.videoSrc,
        ...(mA ? { aspect: mA } : {}),
        ...(separateMobile && phoneBackdrop ? { backdrop: backdropImg(view.mobile.imageSrc) } : {}),
      },
      backdropOn: { phone: phoneBackdrop, wider: desktopBackdrop },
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

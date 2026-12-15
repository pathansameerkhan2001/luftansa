/**
 * Hero Section CMS module (single record).
 *
 * Desktop and mobile each have their own image, focal point and optional
 * muted video. Both images are optional: each screen falls back to the other
 * image, and to the built-in hero image (src/components/hero/hero-banner.ts)
 * when neither is set.
 * Phones never receive the desktop video: when no mobile video is set, phones
 * show the image only. Heading, subtitle and button are optional and render
 * only when filled in.
 *
 * Content stores Media Library object keys, so the Media Library's "where
 * used" check protects every referenced file from deletion.
 */
import { z } from "zod";
import type { CmsModuleDefinition } from "../schemas";
import { CENTER_FOCAL, focalPointSchema, mediaKeySchema, optionalCtaSchema, optionalTextSchema } from "../fields";
import { HERO_BANNER } from "@/components/hero/hero-banner";

const imageSchema = z.object({
  key: mediaKeySchema("image"),
  alt: z.string().trim().min(1, "Describe the image for screen readers").max(200, "Alt text must be 200 characters or fewer"),
}).strict();

const videoSchema = z.object({ key: mediaKeySchema("video") }).strict();

export const heroPayloadSchema = z
  .object({
    desktop: z
      .object({
        image: imageSchema.optional(),
        focal: focalPointSchema.default(CENTER_FOCAL),
        video: videoSchema.optional(),
      })
      .strict(),
    mobile: z
      .object({
        image: imageSchema.optional(),
        focal: focalPointSchema.default(CENTER_FOCAL),
        video: videoSchema.optional(),
      })
      .strict(),
    heading: optionalTextSchema(120, "Heading"),
    subtitle: optionalTextSchema(240, "Subtitle"),
    cta: optionalCtaSchema,
  })
  .strict();

export type HeroPayload = z.infer<typeof heroPayloadSchema>;
export type HeroPayloadInput = z.input<typeof heroPayloadSchema>;

export const HERO_MODULE = {
  id: "hero",
  label: "Hero Section",
  kind: "singleton",
  payload: heroPayloadSchema as unknown as z.ZodType<Record<string, unknown>>,
} as const satisfies CmsModuleDefinition;

/* ------------------------------------------------------------ rendering --- */

export interface HeroViewMedia {
  imageSrc: string;
  alt: string;
  /** CSS object-position, e.g. "40% 50%". */
  position: string;
  videoSrc?: string;
}

export interface HeroView {
  desktop: HeroViewMedia;
  mobile: HeroViewMedia;
  heading?: string;
  subtitle?: string;
  cta?: { label: string; href: string };
}

const position = (f: { x: number; y: number }) => `${f.x}% ${f.y}%`;

/** The image shown when a hero has neither a desktop nor a mobile image: today's built-in hero image. */
export interface HeroFallbackImage {
  src: string;
  alt: string;
}

const builtInFallback = (toUrl: (key: string) => string): HeroFallbackImage => ({ src: HERO_BANNER.key ? toUrl(HERO_BANNER.key) : (HERO_BANNER.src ?? ""), alt: HERO_BANNER.alt });

/**
 * The Media Library image each kind of screen shows (pure): tablets and
 * desktops the desktop image, else the mobile image; phones the mobile image,
 * else the desktop image. Undefined: neither is set (the built-in image shows).
 */
export function heroImageKeys(payload: Pick<HeroPayload, "desktop" | "mobile">): { desktop?: string; mobile?: string } {
  const desktop = payload.desktop.image ?? payload.mobile.image;
  const mobile = payload.mobile.image ?? payload.desktop.image;
  return { ...(desktop ? { desktop: desktop.key } : {}), ...(mobile ? { mobile: mobile.key } : {}) };
}

/**
 * What the storefront renders for a published (or previewed) hero (pure).
 * `toUrl` resolves an object key (getAssetUrl on the server). Each screen
 * falls back to the other screen's image, then to `fallback` (default: the
 * built-in hero image).
 */
export function resolveHeroView(payload: HeroPayload, toUrl: (key: string) => string, fallback: HeroFallbackImage = builtInFallback(toUrl)): HeroView {
  const desktopImage = payload.desktop.image ?? payload.mobile.image;
  const mobileImage = payload.mobile.image ?? payload.desktop.image;
  const media = (image: { key: string; alt: string } | undefined) => (image ? { imageSrc: toUrl(image.key), alt: image.alt } : { imageSrc: fallback.src, alt: fallback.alt });
  return {
    desktop: {
      ...media(desktopImage),
      position: position(payload.desktop.focal),
      ...(payload.desktop.video ? { videoSrc: toUrl(payload.desktop.video.key) } : {}),
    },
    mobile: {
      ...media(mobileImage),
      position: position(payload.mobile.focal),
      // Never the desktop video: phones without a mobile video show the image only.
      ...(payload.mobile.video ? { videoSrc: toUrl(payload.mobile.video.key) } : {}),
    },
    ...(payload.heading ? { heading: payload.heading } : {}),
    ...(payload.subtitle ? { subtitle: payload.subtitle } : {}),
    ...(payload.cta ? { cta: payload.cta } : {}),
  };
}

/** Every Media Library key the hero references (for tests and usage checks). */
export function heroMediaKeys(payload: HeroPayload): string[] {
  return [payload.desktop.image?.key, payload.desktop.video?.key, payload.mobile.image?.key, payload.mobile.video?.key].filter((k): k is string => Boolean(k));
}

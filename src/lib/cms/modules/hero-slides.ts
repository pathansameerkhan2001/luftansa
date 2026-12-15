/**
 * Hero Slides CMS modules: several homepage hero slides, managed in Admin →
 * Hero Slides, on the existing CMS and Media Library (no new storage).
 *
 *   hero-slides     list: one entry per slide. Active = published,
 *                   inactive = unpublished; order = display order.
 *   hero-settings   singleton: autoplay, seconds per slide, transition.
 *
 * A slide has the same content as the single Hero Section (src/lib/cms/modules/hero.ts):
 * an optional desktop image (also the poster shown while a video loads, if it
 * fails and for visitors who prefer reduced motion; without one, tablets and
 * desktops show the mobile image, or the built-in hero image), an optional
 * desktop video, an optional mobile image and video (phones never download the
 * desktop video), focal points, and an optional heading, description (`subtitle`) and
 * button. A slide uses the global hero heights (Admin → Hero → Hero height,
 * src/lib/cms/modules/hero-height.ts) unless it has its own `height`
 * (optional; slides saved before heights existed simply have none).
 * Payloads store Media Library keys only, so the Media Library's
 * "where used" check protects every referenced file from deletion.
 *
 * Storefront precedence (src/components/hero/HeroSection.tsx):
 *   one or more active slides -> the slide carousel
 *   otherwise                 -> the single Hero Section, exactly as before
 *   otherwise                 -> today's built-in hero.
 */
import { z } from "zod";
import { hasBeenPublished, selectPublished } from "../published";
import type { CmsModuleDefinition, ContentEntry } from "../schemas";
import { heroMediaKeys, heroPayloadSchema, resolveHeroView, type HeroView } from "./hero";
import { heroHeightSchema, type HeroHeight } from "./hero-height";

export const MAX_HERO_SLIDES = 8;

/**
 * One slide: the Hero Section payload (same fields, same validation), plus an
 * optional height override. Absent = "Use global settings".
 */
export const heroSlidePayloadSchema = heroPayloadSchema.extend({ height: heroHeightSchema.optional() });
export type HeroSlidePayload = z.infer<typeof heroSlidePayloadSchema>;

/** The heights a slide is shown at: its own override, else the global heights. */
export const slideHeroHeight = (payload: Pick<HeroSlidePayload, "height">, global: HeroHeight): HeroHeight => payload.height ?? global;

export const HERO_SLIDES_MODULE = {
  id: "hero-slides",
  label: "Hero Slides",
  kind: "list",
  payload: heroSlidePayloadSchema as unknown as z.ZodType<Record<string, unknown>>,
  maxEntries: MAX_HERO_SLIDES,
} as const satisfies CmsModuleDefinition;

/* -------------------------------------------------------------- settings --- */

export const HERO_TRANSITIONS = ["fade", "slide"] as const;
export type HeroTransition = (typeof HERO_TRANSITIONS)[number];
export const HERO_INTERVAL_RANGE = { min: 4, max: 15 } as const;

export const heroSettingsPayloadSchema = z
  .object({
    /** Advance automatically (never for visitors who prefer reduced motion). */
    autoplay: z.boolean(),
    /** Seconds each slide stays on screen while autoplaying. */
    intervalSeconds: z
      .number()
      .int("Use whole seconds")
      .min(HERO_INTERVAL_RANGE.min, `At least ${HERO_INTERVAL_RANGE.min} seconds`)
      .max(HERO_INTERVAL_RANGE.max, `At most ${HERO_INTERVAL_RANGE.max} seconds`),
    transition: z.enum(HERO_TRANSITIONS),
  })
  .strict();
export type HeroSettings = z.infer<typeof heroSettingsPayloadSchema>;

export const HERO_SETTINGS_DEFAULT: HeroSettings = { autoplay: true, intervalSeconds: 7, transition: "fade" };

export const HERO_SETTINGS_MODULE = {
  id: "hero-settings",
  label: "Hero Slides settings",
  kind: "singleton",
  payload: heroSettingsPayloadSchema as unknown as z.ZodType<Record<string, unknown>>,
} as const satisfies CmsModuleDefinition;

/* ------------------------------------------------------------- rendering --- */

export interface HeroSlideView extends HeroView {
  id: string;
}

/**
 * The slides the storefront shows (pure): published, in order, each valid
 * payload resolved to URLs. Invalid stored payloads are skipped, never shown
 * half-broken.
 */
export function resolveHeroSlides(items: readonly { id: string; payload: unknown }[], toUrl: (key: string) => string): HeroSlideView[] {
  return items.flatMap((item) => {
    const parsed = heroSlidePayloadSchema.safeParse(item.payload);
    return parsed.success ? [{ id: item.id, ...resolveHeroView(parsed.data, toUrl) }] : [];
  });
}

/** Published settings, or the defaults (never published, deactivated or invalid). */
export function resolveHeroSettings(items: readonly { payload: unknown }[]): HeroSettings {
  const parsed = heroSettingsPayloadSchema.safeParse(items[0]?.payload);
  return parsed.success ? parsed.data : HERO_SETTINGS_DEFAULT;
}

/** Every Media Library key a slide references. */
export const heroSlideMediaKeys = (payload: HeroSlidePayload) => heroMediaKeys(payload);

/**
 * Live Hero Slides that replace the single Hero Section on the homepage (pure):
 * published, within schedule and valid, the same rule HeroSection applies
 * (src/components/hero/HeroSection.tsx). Empty: the homepage shows the Hero Section.
 */
export function heroSlidesOverridingHero(entries: readonly ContentEntry[], now: Date): ContentEntry[] {
  if (!entries.some(hasBeenPublished)) return [];
  const live = new Set(selectPublished(entries, now).filter((item) => heroSlidePayloadSchema.safeParse(item.payload).success).map((item) => item.id));
  return entries.filter((e) => live.has(e.id));
}

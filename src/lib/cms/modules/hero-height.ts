/**
 * Hero height CMS module (single record): the height of the homepage hero on
 * each kind of screen, set in Admin → Hero with sliders.
 *
 *   desktop  screens 1024px and wider
 *   tablet   screens 640–1023px (tablets, iPads, small laptops in portrait)
 *   mobile   screens narrower than 640px (phones)
 *
 * The same heights are used by the single Hero Section and, by default, by
 * every Hero Slide (a slide may override them: src/lib/cms/modules/hero-slides.ts).
 * Like every CMS module it has a draft and a published version: the storefront
 * only ever uses the published heights, or HERO_HEIGHT_DEFAULT when none have
 * been published (records saved before this module existed keep working).
 */
import { z } from "zod";
import type { CmsModuleDefinition } from "../schemas";

export const HERO_DEVICES = ["desktop", "tablet", "mobile"] as const;
export type HeroDevice = (typeof HERO_DEVICES)[number];

/** Screen widths (CSS px) each height applies to. Mobile ends at MOBILE_MAX_WIDTH_PX (fields.ts), tablet at Tailwind `lg` (1024px). */
export const HERO_DEVICE_WIDTHS: Record<HeroDevice, { min: number; max: number; label: string }> = {
  desktop: { min: 1024, max: 2560, label: "1024px and wider" },
  tablet: { min: 640, max: 1023, label: "640–1023px" },
  mobile: { min: 320, max: 639, label: "narrower than 640px" },
};

/** Slider limits per device, in CSS px (whole tens). */
export const HERO_HEIGHT_RANGE: Record<HeroDevice, { min: number; max: number }> = {
  desktop: { min: 480, max: 1100 },
  tablet: { min: 400, max: 960 },
  mobile: { min: 320, max: 760 },
};
export const HERO_HEIGHT_STEP = 10;

/** Recommended starting heights: a prominent hero that still leaves the benefits strip in view. */
export const HERO_HEIGHT_DEFAULT = { desktop: 800, tablet: 650, mobile: 500 } as const satisfies Record<HeroDevice, number>;

const LABEL: Record<HeroDevice, string> = { desktop: "Desktop", tablet: "Tablet", mobile: "Mobile" };
const px = (device: HeroDevice) => {
  const { min, max } = HERO_HEIGHT_RANGE[device];
  return z
    .number(`${LABEL[device]} height must be a number`)
    .int(`${LABEL[device]} height must be a whole number of pixels`)
    .min(min, `${LABEL[device]} height must be at least ${min}px`)
    .max(max, `${LABEL[device]} height must be at most ${max}px`);
};

export const heroHeightSchema = z.object({ desktop: px("desktop"), tablet: px("tablet"), mobile: px("mobile") }).strict();
export type HeroHeight = z.infer<typeof heroHeightSchema>;

export const HERO_HEIGHT_MODULE = {
  id: "hero-height",
  label: "Hero height",
  kind: "singleton",
  payload: heroHeightSchema as unknown as z.ZodType<Record<string, unknown>>,
} as const satisfies CmsModuleDefinition;

/** Published heights, or the recommended defaults (never published, deactivated, invalid or database unavailable). */
export function resolveHeroHeight(items: readonly { payload: unknown }[]): HeroHeight {
  const parsed = heroHeightSchema.safeParse(items[0]?.payload);
  return parsed.success ? parsed.data : { ...HERO_HEIGHT_DEFAULT };
}

/** Clamps any number into a device's slider range, on the slider step (for the admin form). */
export function clampHeroHeight(device: HeroDevice, value: number): number {
  const { min, max } = HERO_HEIGHT_RANGE[device];
  if (!Number.isFinite(value)) return HERO_HEIGHT_DEFAULT[device];
  return Math.min(max, Math.max(min, Math.round(value / HERO_HEIGHT_STEP) * HERO_HEIGHT_STEP));
}

export const sameHeroHeight = (a: HeroHeight, b: HeroHeight) => a.desktop === b.desktop && a.tablet === b.tablet && a.mobile === b.mobile;

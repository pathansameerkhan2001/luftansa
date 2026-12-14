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

// Devices and their screen widths live in a dependency-free module (browser components import them without zod).
import { HERO_DEVICES, HERO_DEVICE_WIDTHS, type HeroDevice } from "../breakpoints";
export { HERO_DEVICES, HERO_DEVICE_WIDTHS, type HeroDevice };

/** Slider limits per device, in CSS px (whole tens). */
export const HERO_HEIGHT_RANGE: Record<HeroDevice, { min: number; max: number }> = {
  desktop: { min: 480, max: 1100 },
  tablet: { min: 400, max: 960 },
  mobile: { min: 320, max: 760 },
};
export const HERO_HEIGHT_STEP = 10;

/**
 * Recommended starting heights, tuned for the wide (8:3) hero banners and the 3:4 phone images:
 *   desktop 620  fills every desktop width from 1024px (no blurred bands) while keeping most of the banner's width;
 *   tablet  400  the tallest height a wide banner fills across all tablet widths (640–1023px);
 *   mobile  520  a 3:4 phone image shown whole on a 390px phone.
 */
export const HERO_HEIGHT_DEFAULT = { desktop: 620, tablet: 400, mobile: 520 } as const satisfies Record<HeroDevice, number>;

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

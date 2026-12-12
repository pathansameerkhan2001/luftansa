/**
 * Screen-size constants shared by the storefront and the admin (pure, no
 * dependencies).
 *
 * Kept apart from the CMS schema modules (fields.ts, modules/hero-height.ts,
 * which re-export them) on purpose: those modules build zod schemas, and a
 * browser component that imported a constant from them pulled the whole zod
 * library (~100 KB of JavaScript) into every storefront page. Client
 * components import these from here.
 */

/** Desktop/mobile split used by every storefront section: phones are below 640px (Tailwind `sm`). */
export const MOBILE_MAX_WIDTH_PX = 639;
export const MOBILE_MEDIA_QUERY = `(max-width: ${MOBILE_MAX_WIDTH_PX}px)`;

export const HERO_DEVICES = ["desktop", "tablet", "mobile"] as const;
export type HeroDevice = (typeof HERO_DEVICES)[number];

/** Screen widths (CSS px) each hero height applies to. Mobile ends at MOBILE_MAX_WIDTH_PX, tablet at Tailwind `lg` (1024px). */
export const HERO_DEVICE_WIDTHS: Record<HeroDevice, { min: number; max: number; label: string }> = {
  desktop: { min: 1024, max: 2560, label: "1024px and wider" },
  tablet: { min: 640, max: 1023, label: "640–1023px" },
  mobile: { min: 320, max: 639, label: "narrower than 640px" },
};
